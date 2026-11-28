import path from 'path';

// 单元测试不依赖真实部署配置，统一指向固定的测试配置
process.env.CATNOOK_CONFIG_PATH = path.join(
  __dirname,
  'fixtures',
  'config.test.json',
);
process.env.LOG_LEVEL = 'silent';
