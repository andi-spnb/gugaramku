module.exports = {
  apps: [
    {
      name: 'gugaramku-web',
      cwd: '/root/gugaramku',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3002',
      instances: 1,
      exec_mode: 'fork',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '600M',
      error_file: '/root/.pm2/logs/gugaramku-error.log',
      out_file: '/root/.pm2/logs/gugaramku-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
