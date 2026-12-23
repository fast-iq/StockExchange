import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "ru.fastiq.stockexchange",
  appName: "StockExchange",
  webDir: "dist",
  server: {
    // The self-hosted panel runs over plain HTTP on the user's VPS.
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
