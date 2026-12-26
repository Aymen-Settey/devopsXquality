import { defineConfig } from 'vitest/config';

// Tests unitaires du frontend (PA-32), séparés de vite.config.ts pour ne pas toucher au build de production.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      // Les trois modules visés par le plan d'action : logique pure, sans interface.
      include: ['utils/geo.ts', 'utils/schemas.ts', 'services/apiService.ts'],
      reporter: ['text', 'lcovonly'],
      reportsDirectory: 'coverage',
      // Seuil du contrat qualité, vérifié fichier par fichier : la commande échoue en dessous.
      thresholds: { perFile: true, lines: 60 },
    },
  },
});
