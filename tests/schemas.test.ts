import { describe, expect, it } from 'vitest';
import {
  getFieldErrors,
  groveNameSchema,
  loginSchema,
  signupSchema,
  stepCompletionSchema,
  treatmentLogSchema,
} from '../utils/schemas';

const TRAITEMENT = { groveId: 'g1', treatmentType: 'spray', product: 'Cuivre', quantity: '50L' };

describe('connexion et inscription', () => {
  it('accepte des saisies valides', () => {
    expect(loginSchema.safeParse({ email: 'a@example.com', password: 'secret1' }).success).toBe(true);
    expect(signupSchema.safeParse({ name: 'Aya', email: 'a@example.com', password: 'secret1' }).success).toBe(true);
  });

  it('refuse une adresse invalide et un mot de passe de moins de 6 caractères', () => {
    const erreurs = getFieldErrors(loginSchema.safeParse({ email: 'pas-une-adresse', password: '12345' }));
    expect(erreurs).toEqual({
      email: 'Invalid email address',
      password: 'Password must be at least 6 characters',
    });
  });

  it('refuse un nom fait d’espaces', () => {
    const erreurs = getFieldErrors(signupSchema.safeParse({ name: '   ', email: 'a@example.com', password: 'secret1' }));
    expect(erreurs).toEqual({ name: 'Name must be at least 2 characters' });
  });
});

describe('parcelle', () => {
  it('exige un nom de 2 à 100 caractères', () => {
    expect(groveNameSchema.safeParse({ name: 'Oliveraie Nord' }).success).toBe(true);
    expect(groveNameSchema.safeParse({ name: 'x' }).success).toBe(false);
    expect(groveNameSchema.safeParse({ name: 'x'.repeat(101) }).success).toBe(false);
  });
});

describe('traitement (tâche T3 du test utilisateur)', () => {
  it('accepte un traitement complet, et une quantité absente', () => {
    expect(treatmentLogSchema.safeParse(TRAITEMENT).success).toBe(true);
    expect(treatmentLogSchema.safeParse({ ...TRAITEMENT, quantity: undefined }).success).toBe(true);
  });

  it('refuse une quantité sans chiffre', () => {
    const erreurs = getFieldErrors(treatmentLogSchema.safeParse({ ...TRAITEMENT, quantity: 'beaucoup' }));
    expect(Object.keys(erreurs)).toEqual(['quantity']);
    expect(erreurs.quantity).toContain('must include a number');
  });

  it('signale chaque champ obligatoire manquant', () => {
    const erreurs = getFieldErrors(treatmentLogSchema.safeParse({ groveId: '', treatmentType: 'inconnu', product: '' }));
    expect(Object.keys(erreurs).sort()).toEqual(['groveId', 'product', 'treatmentType']);
  });
});

describe('étape de plan de traitement', () => {
  it('tout est facultatif, mais un produit d’une lettre est refusé', () => {
    expect(stepCompletionSchema.safeParse({}).success).toBe(true);
    expect(getFieldErrors(stepCompletionSchema.safeParse({ product: 'x' }))).toEqual({ product: 'Product name too short' });
  });
});

describe('getFieldErrors', () => {
  it('ne rend rien quand la saisie est valide', () => {
    expect(getFieldErrors({ success: true })).toEqual({});
  });

  it('garde le premier message de chaque champ et ignore les erreurs sans champ', () => {
    const issues = [
      { path: ['email'], message: 'premier' },
      { path: ['email'], message: 'second' },
      { path: [], message: 'global' },
    ];
    expect(getFieldErrors({ success: false, error: { issues } })).toEqual({ email: 'premier' });
  });
});
