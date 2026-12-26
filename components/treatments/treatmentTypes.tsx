import React from 'react';
import { Bug, Droplets, Scissors, Sprout, TreePine } from 'lucide-react';
import type { TreatmentType } from '../../types';

export const TREATMENT_TYPES: { value: TreatmentType; label: string; icon: React.ReactNode }[] = [
  { value: 'spray', label: 'Spray', icon: <Droplets className="w-4 h-4" /> },
  { value: 'fertilizer', label: 'Fertilizer', icon: <Sprout className="w-4 h-4" /> },
  { value: 'pruning', label: 'Pruning', icon: <Scissors className="w-4 h-4" /> },
  { value: 'irrigation', label: 'Irrigation', icon: <Droplets className="w-4 h-4" /> },
  { value: 'biological', label: 'Biological', icon: <Bug className="w-4 h-4" /> },
  { value: 'other', label: 'Other', icon: <TreePine className="w-4 h-4" /> },
];

export function treatmentIcon(type: TreatmentType) {
  return TREATMENT_TYPES.find(t => t.value === type)?.icon ?? <TreePine className="w-4 h-4" />;
}
