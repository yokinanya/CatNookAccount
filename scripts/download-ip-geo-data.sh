#!/usr/bin/env bash
#
# 下载 IP Geo Service 需要的 ip2region xdb 与 GeoLite2 mmdb 数据文件。
#
#   - 直接访问官方地址，自动复用 HTTP_PROXY / HTTPS_PROXY / ALL_PROXY 环境变量，
#     也可以用 --proxy 显式指定（优先级高于环境变量）。
#   - GeoLite2 默认取 P3TERX/GeoLite.mmdb 的镜像副本，不需要 MaxMind 账号；
#     --geoip-source official 时改为从 MaxMind 下载，必须提供 License Key。
#   - 已存在且大小正常的文件默认跳过，使用 --force 强制重新下载。
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
output_dir="${script_dir}/../ip-geo-service/data"
geoip_source="mirror"
maxmind_license_key="${MAXMIND_LICENSE_KEY:-}"
explicit_proxy=""
force=0
skip_ip2region=0
skip_geoip=0

ip2region_base="https://raw.githubusercontent.com/lionsoul2014/ip2region/master/data"
ip2region_files=("ip2region_v4.xdb" "ip2region_v6.xdb")
geoip_mirror_base="https://raw.githubusercontent.com/P3TERX/GeoLite.mmdb/download"
geoip_files=("GeoLite2-City.mmdb" "GeoLite2-ASN.mmdb")
maxmind_url="https://download.maxmind.com/app/geoip_download"

# 数据文件都大于 10MB，小于该阈值基本可以判定下载到了错误页面
min_database_bytes=1048576

usage() {
  cat <<'EOF'
用法：download-ip-geo-data.sh [选项]

  --output <dir>                 输出目录，默认 ip-geo-service/data
  --geoip-source mirror|official GeoLite2 来源，默认 mirror（P3TERX 副本，无需 License Key）
  --maxmind-license-key <key>    下载官方 GeoLite2 所需的 MaxMind License Key
  --proxy <url>                  显式指定代理，默认读取 HTTP_PROXY / HTTPS_PROXY / ALL_PROXY
  --force                        已存在的文件也重新下载
  --skip-ip2region               跳过 ip2region xdb
  --skip-geoip                   跳过 GeoLite2 mmdb
  -h, --help                     显示本帮助

示例：
  ./scripts/download-ip-geo-data.sh
  HTTPS_PROXY=http://127.0.0.1:7890 ./scripts/download-ip-geo-data.sh
  ./scripts/download-ip-geo-data.sh --geoip-source official --maxmind-license-key <key>
EOF
}

require_value() {
  if [[ $# -lt 2 || -z "${2:-}" ]]; then
    echo "参数 $1 需要一个值" >&2
    exit 1
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --output) require_value "$1" "${2:-}"; output_dir="$2"; shift 2 ;;
    --geoip-source) require_value "$1" "${2:-}"; geoip_source="$2"; shift 2 ;;
    --maxmind-license-key) require_value "$1" "${2:-}"; maxmind_license_key="$2"; shift 2 ;;
    --proxy) require_value "$1" "${2:-}"; explicit_proxy="$2"; shift 2 ;;
    --force) force=1; shift ;;
    --skip-ip2region) skip_ip2region=1; shift ;;
    --skip-geoip) skip_geoip=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数：$1" >&2; exit 1 ;;
  esac
done

case "${geoip_source}" in
  mirror|official) ;;
  *) echo "--geoip-source 只支持 mirror 或 official" >&2; exit 1 ;;
esac

if [[ ${skip_ip2region} -eq 1 && ${skip_geoip} -eq 1 ]]; then
  echo "--skip-ip2region 与 --skip-geoip 不能同时指定" >&2
  exit 1
fi

tmp_dir=""
cleanup() {
  if [[ -n "${tmp_dir}" && -d "${tmp_dir}" ]]; then
    rm -rf "${tmp_dir}"
  fi
}
trap cleanup EXIT

file_size() {
  wc -c < "$1" | tr -d ' '
}

size_mb() {
  awk -v bytes="$(file_size "$1")" 'BEGIN { printf "%.1f", bytes / 1048576 }'
}

is_usable_file() {
  local path="$1"
  [[ -f "${path}" ]] || return 1
  (( $(file_size "${path}") >= min_database_bytes ))
}

should_skip() {
  local path="$1"
  [[ ${force} -eq 1 ]] && return 1
  [[ -f "${path}" ]] || return 1

  if is_usable_file "${path}"; then
    return 0
  fi

  echo "已存在的文件过小，将重新下载：${path}" >&2
  return 1
}

# 显式 --proxy 优先，否则由 curl 读取环境变量
effective_proxy="${explicit_proxy}"
proxy_source=""
if [[ -z "${effective_proxy}" ]]; then
  for name in HTTPS_PROXY https_proxy HTTP_PROXY http_proxy ALL_PROXY all_proxy; do
    if [[ -n "${!name:-}" ]]; then
      effective_proxy="${!name}"
      proxy_source="（来自环境变量 ${name}）"
      break
    fi
  done
fi

mask_proxy() {
  printf '%s' "$1" | sed -E 's#(://)[^/@]+@#\1***@#'
}

download_with_retry() {
  local label="$1"
  local url="$2"
  local path="$3"
  local http_code

  echo "下载：${label} <- ${url}"

  local proxy_args=()
  if [[ -n "${explicit_proxy}" ]]; then
    proxy_args=(--proxy "${explicit_proxy}")
  fi

  if http_code="$(curl --fail --location --silent --show-error \
    "${proxy_args[@]}" \
    --retry 3 --retry-delay 3 --retry-connrefused \
    --connect-timeout 20 --max-time 900 \
    --write-out '%{http_code}' \
    --output "${path}" "${url}")"; then
    :
  else
    local exit_code=$?
    rm -f "${path}"

    if [[ "${http_code}" =~ ^4[0-9][0-9]$ ]]; then
      echo "下载失败（HTTP ${http_code}）：${url}" >&2
    else
      echo "下载失败（curl 退出码 ${exit_code}）：${url}" >&2
    fi
    exit 1
  fi

  if ! is_usable_file "${path}"; then
    rm -f "${path}"
    echo "下载结果不可用：${path}" >&2
    exit 1
  fi
}

save_file() {
  local file_name="$1"
  local url="$2"
  local target="${output_dir}/${file_name}"

  if should_skip "${target}"; then
    echo "跳过（已存在）：${file_name}"
    return
  fi

  download_with_retry "${file_name}" "${url}" "${target}"
  echo "完成：${file_name}（$(size_mb "${target}") MB）"
}

save_maxmind_edition() {
  local file_name="$1"
  local edition="${file_name%.mmdb}"
  local target="${output_dir}/${file_name}"

  if should_skip "${target}"; then
    echo "跳过（已存在）：${file_name}"
    return
  fi

  if [[ -z "${tmp_dir}" ]]; then
    tmp_dir="$(mktemp -d)"
  fi

  local archive="${tmp_dir}/${edition}.tar.gz"
  local encoded_key
  encoded_key="$(printf '%s' "${maxmind_license_key}" | sed -e 's/%/%25/g' -e 's/ /%20/g')"
  local url="${maxmind_url}?edition_id=${edition}&license_key=${encoded_key}&suffix=tar.gz"

  download_with_retry "${edition}" "${url}" "${archive}"
  tar -xzf "${archive}" -C "${tmp_dir}"

  local mmdb
  mmdb="$(find "${tmp_dir}" -type f -name "${file_name}" -print -quit)"
  if [[ -z "${mmdb}" ]]; then
    echo "压缩包内未找到 ${file_name}" >&2
    exit 1
  fi

  mv -f "${mmdb}" "${target}"

  if ! is_usable_file "${target}"; then
    rm -f "${target}"
    echo "解压结果不可用：${target}" >&2
    exit 1
  fi

  echo "完成：${file_name}（$(size_mb "${target}") MB）"
}

mkdir -p "${output_dir}"
output_dir="$(cd "${output_dir}" && pwd)"

echo "输出目录：${output_dir}"
echo "GeoLite2 来源：${geoip_source}"
if [[ -n "${effective_proxy}" ]]; then
  echo "网络代理：$(mask_proxy "${effective_proxy}")${proxy_source}"
else
  echo "网络代理：未使用（直连）"
fi

if [[ ${skip_ip2region} -eq 0 ]]; then
  for name in "${ip2region_files[@]}"; do
    save_file "${name}" "${ip2region_base}/${name}"
  done
fi

if [[ ${skip_geoip} -eq 0 ]]; then
  if [[ "${geoip_source}" == "official" ]]; then
    if [[ -z "${maxmind_license_key}" ]]; then
      cat >&2 <<'EOF'
--geoip-source official 需要 MaxMind License Key 才能在官方渠道下载 GeoLite2。
请先在 https://www.maxmind.com/en/geolite2/signup 注册并生成 License Key，然后：
  ./scripts/download-ip-geo-data.sh --geoip-source official --maxmind-license-key <key>
或设置环境变量 MAXMIND_LICENSE_KEY 后重新运行。
不传 --geoip-source official 时默认使用镜像副本，无需 License Key。
EOF
      exit 1
    fi

    for name in "${geoip_files[@]}"; do
      save_maxmind_edition "${name}"
    done
  else
    for name in "${geoip_files[@]}"; do
      save_file "${name}" "${geoip_mirror_base}/${name}"
    done
  fi
fi

echo
echo "数据文件状态："
ls -lh "${output_dir}" | tail -n +2
