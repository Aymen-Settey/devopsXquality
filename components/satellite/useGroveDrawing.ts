import { useState } from 'react';
import type { LatLngTuple } from 'leaflet';
import { getFieldErrors, groveNameSchema } from '../../utils/schemas';

/** Dessin d'une nouvelle parcelle : tracé sur la carte, puis nom et enregistrement. */
export function useGroveDrawing(saveGrove: (name: string, vertices: LatLngTuple[]) => Promise<boolean>) {
  const [drawing, setDrawing] = useState(false);
  const [vertices, setVertices] = useState<LatLngTuple[] | null>(null);
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const reset = (active: boolean) => {
    setDrawing(active);
    setVertices(null);
    setName('');
  };
  const complete = (points: LatLngTuple[]) => {
    setVertices(points);
    setDrawing(false);
  };

  const save = async () => {
    if (!vertices) return;
    const result = groveNameSchema.safeParse({ name });
    if (!result.success) {
      setErrors(getFieldErrors(result));
      return;
    }
    setErrors({});
    if (await saveGrove(name.trim(), vertices)) {
      setVertices(null);
      setName('');
    }
  };

  return { drawing, vertices, name, setName, errors, start: () => reset(true), cancel: () => reset(false), complete, save };
}

export type GroveDrawing = ReturnType<typeof useGroveDrawing>;
