import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.spnbdigital.gugaramku',
  appName: 'GuGaramKu',
  server: { url: 'https://gugaramku.spnbdigital.id', cleartext: false },
  android: { allowMixedContent: false },
};

export default config;
