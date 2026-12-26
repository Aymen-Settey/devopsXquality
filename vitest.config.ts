import { defineConfig } from 'vitest/config';

// Tests unitaires du frontend (PA-32), séparés de vite.config.ts pour ne pas toucher au build de production.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      // Modules de PA-32 (logique pure), puis page Settings découpée par PA-31.
      include: ['utils/geo.ts', 'utils/schemas.ts', 'services/apiService.ts', 'utils/settings.ts', 'pages/Settings.tsx', 'components/settings/**', 'utils/satellite.ts', 'pages/SatelliteMap.tsx', 'components/satellite/**', 'utils/uav.ts', 'pages/UAVInspections.tsx', 'components/uav/**', 'utils/treatments.ts', 'pages/Treatments.tsx', 'components/treatments/**'],
      reporter: ['text', 'lcovonly'],
      reportsDirectory: 'coverage',
      // Seuil du contrat qualité, vérifié fichier par fichier : la commande échoue en dessous.
      thresholds: { perFile: true, lines: 60 },
    },
  },
});
