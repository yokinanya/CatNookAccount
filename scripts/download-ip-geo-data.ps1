#Requires -Version 7.0
<#
.SYNOPSIS
    下载 IP Geo Service 需要的 ip2region xdb 与 GeoLite2 mmdb 数据文件。

.DESCRIPTION
    直接访问官方地址，自动复用 HTTP_PROXY / HTTPS_PROXY / ALL_PROXY 环境变量，
    也可以用 -Proxy 显式指定（优先级高于环境变量）。

    GeoLite2 默认取 P3TERX/GeoLite.mmdb 的镜像副本，不需要 MaxMind 账号；
    使用 -GeoIpSource official 时改为从 MaxMind 下载，此时必须提供 License Key
    （https://www.maxmind.com/en/geolite2/signup）。

    已存在且大小正常的文件默认跳过，使用 -Force 强制重新下载。

.EXAMPLE
    pwsh -File scripts/download-ip-geo-data.ps1

.EXAMPLE
    $env:HTTPS_PROXY = 'http://127.0.0.1:7890'; pwsh -File scripts/download-ip-geo-data.ps1

.EXAMPLE
    pwsh -File scripts/download-ip-geo-data.ps1 -GeoIpSource official -MaxMindLicenseKey <key>
#>
[CmdletBinding()]
param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot '..\ip-geo-service\data'),
    [ValidateSet('mirror', 'official')]
    [string]$GeoIpSource = 'mirror',
    [string]$MaxMindLicenseKey = $env:MAXMIND_LICENSE_KEY,
    [string]$Proxy = '',
    [switch]$Force,
    [switch]$SkipIp2Region,
    [switch]$SkipGeoIP
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Ip2RegionBase = 'https://raw.githubusercontent.com/lionsoul2014/ip2region/master/data'
$Ip2RegionFiles = @('ip2region_v4.xdb', 'ip2region_v6.xdb')

$GeoIpMirrorBase = 'https://raw.githubusercontent.com/P3TERX/GeoLite.mmdb/download'
$GeoIpFiles = @('GeoLite2-City.mmdb', 'GeoLite2-ASN.mmdb')

$MaxMindDownloadUrl = 'https://download.maxmind.com/app/geoip_download'

# 数据文件都大于 10MB，小于该阈值基本可以判定下载到了错误页面
$MinDatabaseBytes = 1MB
$MaxAttempts = 3
$RetryDelaySeconds = 3
$MinClientErrorStatus = 400
$MaxClientErrorStatus = 499
$ProxyEnvironmentVariables = @(
    'HTTPS_PROXY', 'https_proxy',
    'HTTP_PROXY', 'http_proxy',
    'ALL_PROXY', 'all_proxy'
)

function Resolve-ProxyUrl {
    param([string]$Explicit)

    if (-not [string]::IsNullOrWhiteSpace($Explicit)) { return $Explicit.Trim() }

    foreach ($name in $ProxyEnvironmentVariables) {
        $value = [Environment]::GetEnvironmentVariable($name)
        if (-not [string]::IsNullOrWhiteSpace($value)) { return $value.Trim() }
    }

    return ''
}

function Format-ProxyForLog {
    param([string]$ProxyUrl)

    if ([string]::IsNullOrWhiteSpace($ProxyUrl)) { return '未使用（直连）' }

    try {
        $uri = [uri]$ProxyUrl
        $credential = if ($uri.UserInfo) { '***@' } else { '' }
        return "$($uri.Scheme)://$credential$($uri.Host):$($uri.Port)"
    }
    catch {
        return '已设置（已隐藏）'
    }
}

function Test-UsableFile {
    param(
        [Parameter(Mandatory)][string]$Path,
        [long]$MinBytes = $MinDatabaseBytes
    )

    if (-not (Test-Path -LiteralPath $Path)) { return $false }
    return (Get-Item -LiteralPath $Path).Length -ge $MinBytes
}

function Test-SkipExisting {
    param([Parameter(Mandatory)][string]$Path)

    if ($Force) { return $false }
    if (-not (Test-Path -LiteralPath $Path)) { return $false }
    if (Test-UsableFile -Path $Path) { return $true }

    Write-Warning "已存在的文件过小，将重新下载：$Path"
    return $false
}

function Get-ErrorStatus {
    param([Parameter(Mandatory)]$ErrorRecord)

    $response = $ErrorRecord.Exception.Response
    if ($null -eq $response) { return 0 }
    return [int]$response.StatusCode
}

function Invoke-Download {
    param(
        [Parameter(Mandatory)][string]$Url,
        [Parameter(Mandatory)][string]$TargetPath,
        [string]$ProxyUrl
    )

    $parameters = @{
        Uri             = $Url
        OutFile         = $TargetPath
        TimeoutSec      = 600
        UseBasicParsing = $true
    }
    if ($ProxyUrl) { $parameters.Proxy = $ProxyUrl }

    Invoke-WebRequest @parameters
}

function Invoke-DownloadWithRetry {
    param(
        [Parameter(Mandatory)][string]$Label,
        [Parameter(Mandatory)][string]$Url,
        [Parameter(Mandatory)][string]$TargetPath,
        [string]$ProxyUrl,
        [long]$MinBytes = $MinDatabaseBytes
    )

    Write-Host "下载：$Label <- $Url"

    for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
        try {
            Invoke-Download -Url $Url -TargetPath $TargetPath -ProxyUrl $ProxyUrl
            break
        }
        catch {
            Remove-Item -LiteralPath $TargetPath -Force -ErrorAction SilentlyContinue
            $status = Get-ErrorStatus -ErrorRecord $_

            # 4xx 属于请求本身的问题，重试不会成功
            if ($status -ge $MinClientErrorStatus -and $status -le $MaxClientErrorStatus) {
                throw "下载失败（HTTP $status）：$Url"
            }

            if ($attempt -ge $MaxAttempts) {
                throw "下载失败：$Url$([Environment]::NewLine)$($_.Exception.Message)"
            }

            Write-Warning "下载失败（第 $attempt/$MaxAttempts 次）：$($_.Exception.Message)，${RetryDelaySeconds}s 后重试"
            Start-Sleep -Seconds $RetryDelaySeconds
        }
    }

    if (-not (Test-UsableFile -Path $TargetPath -MinBytes $MinBytes)) {
        Remove-Item -LiteralPath $TargetPath -Force -ErrorAction SilentlyContinue
        throw "下载结果不可用：$TargetPath"
    }
}

function Write-CompletedFile {
    param([Parameter(Mandatory)][string]$Path)

    $sizeMb = [math]::Round((Get-Item -LiteralPath $Path).Length / 1MB, 1)
    Write-Host "完成：$(Split-Path -Leaf $Path)（${sizeMb} MB）"
}

function Save-DatabaseFile {
    param(
        [Parameter(Mandatory)][string]$FileName,
        [Parameter(Mandatory)][string]$Url,
        [string]$ProxyUrl
    )

    $targetPath = Join-Path $OutputDirectory $FileName
    if (Test-SkipExisting -Path $targetPath) {
        Write-Host "跳过（已存在）：$FileName"
        return
    }

    Invoke-DownloadWithRetry -Label $FileName -Url $Url -TargetPath $targetPath -ProxyUrl $ProxyUrl
    Write-CompletedFile -Path $targetPath
}

function Save-MaxMindEdition {
    param(
        [Parameter(Mandatory)][string]$FileName,
        [string]$ProxyUrl
    )

    $edition = [System.IO.Path]::GetFileNameWithoutExtension($FileName)
    $targetPath = Join-Path $OutputDirectory $FileName
    if (Test-SkipExisting -Path $targetPath) {
        Write-Host "跳过（已存在）：$FileName"
        return
    }

    $tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("catnook-geoip-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tempDir -Force | Out-Null

    try {
        $archivePath = Join-Path $tempDir "$edition.tar.gz"
        $query = @(
            "edition_id=$edition"
            "license_key=$([uri]::EscapeDataString($MaxMindLicenseKey.Trim()))"
            'suffix=tar.gz'
        ) -join '&'

        Invoke-DownloadWithRetry -Label $edition -Url "$MaxMindDownloadUrl`?$query" `
            -TargetPath $archivePath -ProxyUrl $ProxyUrl

        tar -xzf $archivePath -C $tempDir

        $mmdb = Get-ChildItem -LiteralPath $tempDir -Recurse -Filter $FileName -File |
            Select-Object -First 1
        if (-not $mmdb) { throw "压缩包内未找到 $FileName" }

        Move-Item -LiteralPath $mmdb.FullName -Destination $targetPath -Force

        if (-not (Test-UsableFile -Path $targetPath)) {
            Remove-Item -LiteralPath $targetPath -Force -ErrorAction SilentlyContinue
            throw "解压结果不可用：$targetPath"
        }

        Write-CompletedFile -Path $targetPath
    }
    finally {
        Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

$OutputDirectory = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null

$proxyUrl = Resolve-ProxyUrl -Explicit $Proxy
$proxySource = if ($proxyUrl -and [string]::IsNullOrWhiteSpace($Proxy)) { '（来自环境变量）' } else { '' }

Write-Host "输出目录：$OutputDirectory"
Write-Host "GeoLite2 来源：$GeoIpSource"
Write-Host "网络代理：$(Format-ProxyForLog -ProxyUrl $proxyUrl)$proxySource"

if ($SkipIp2Region -and $SkipGeoIP) {
    throw 'SkipIp2Region 与 SkipGeoIP 不能同时指定'
}

if (-not $SkipIp2Region) {
    foreach ($name in $Ip2RegionFiles) {
        Save-DatabaseFile -FileName $name -Url "$Ip2RegionBase/$name" -ProxyUrl $proxyUrl
    }
}

if (-not $SkipGeoIP) {
    if ($GeoIpSource -eq 'official') {
        if ([string]::IsNullOrWhiteSpace($MaxMindLicenseKey)) {
            throw @'
-GeoIpSource official 需要 MaxMind License Key 才能在官方渠道下载 GeoLite2。
请先在 https://www.maxmind.com/en/geolite2/signup 注册并生成 License Key，然后：
  pwsh -File scripts/download-ip-geo-data.ps1 -GeoIpSource official -MaxMindLicenseKey <key>
或设置环境变量 MAXMIND_LICENSE_KEY 后重新运行。
不传 -GeoIpSource official 时默认使用镜像副本，无需 License Key。
'@
        }

        foreach ($name in $GeoIpFiles) {
            Save-MaxMindEdition -FileName $name -ProxyUrl $proxyUrl
        }
    }
    else {
        foreach ($name in $GeoIpFiles) {
            Save-DatabaseFile -FileName $name -Url "$GeoIpMirrorBase/$name" -ProxyUrl $proxyUrl
        }
    }
}

Write-Host ''
Write-Host '数据文件状态：'
Get-ChildItem -LiteralPath $OutputDirectory -File |
    Sort-Object Name |
    ForEach-Object { '{0,-24} {1,10:N1} MB' -f $_.Name, ($_.Length / 1MB) }
