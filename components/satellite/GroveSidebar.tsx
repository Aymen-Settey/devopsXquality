import React from 'react';
import { Plus, Trash2, Trees } from 'lucide-react';
import type { GroveParcel } from '../../types';
import { DrawingPanel } from './DrawingPanel';
import type { GroveDrawing } from './useGroveDrawing';

interface ListProps {
  groves: GroveParcel[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (groveId: string) => void;
  onDelete: (groveId: string) => void;
}

function GroveRow({ grove, selected, onSelect, onDelete }: Pick<ListProps, 'onSelect' | 'onDelete'> & { grove: GroveParcel; selected: boolean }) {
  return (
    <div
      onClick={() => onSelect(grove.id)}
      className={`p-3 cursor-pointer transition-colors ${
        selected
          ? 'bg-olive-50 dark:bg-olive-900/20'
          : 'hover:bg-slate-50 dark:hover:bg-slate-700/50'
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <Trees className="w-4 h-4 text-olive-600 dark:text-olive-400 flex-shrink-0" />
          <span className="text-sm font-medium text-slate-800 dark:text-white truncate">
            {grove.name}
          </span>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete(grove.id);
          }}
          className="p-1 text-slate-400 hover:text-red-500 transition-colors flex-shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 ml-6">
        {grove.areaHectares} ha
      </p>
    </div>
  );
}

function GroveList({ groves, loading, selectedId, onSelect, onDelete }: ListProps) {
  if (loading) {
    return <div className="p-4 text-center text-slate-400 text-sm">Loading groves...</div>;
  }
  if (groves.length === 0) {
    return (
      <div className="p-6 text-center">
        <Trees className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
        <p className="text-sm text-slate-400 dark:text-slate-500">No groves registered yet</p>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
          Click "Register New Grove" to start
        </p>
      </div>
    );
  }
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-700">
      {groves.map((grove) => (
        <GroveRow key={grove.id} grove={grove} selected={selectedId === grove.id} onSelect={onSelect} onDelete={onDelete} />
      ))}
    </div>
  );
}

function PinLegend() {
  return (
    <div className="p-3 border-t border-slate-200 dark:border-slate-700 space-y-1">
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase">
        Map Pins
      </p>
      <div className="flex gap-3">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-green-600 rounded-full"></span>
          <span className="text-xs text-slate-500 dark:text-slate-400">Healthy</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-red-500 rounded-full"></span>
          <span className="text-xs text-slate-500 dark:text-slate-400">Disease</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-green-600 rounded-full border-2 border-green-300"></span>
          <span className="text-xs text-slate-500 dark:text-slate-400">Treated</span>
        </div>
      </div>
    </div>
  );
}

export function GroveSidebar({ drawing, showLegend, ...list }: ListProps & { drawing: GroveDrawing; showLegend: boolean }) {
  return (
    <div className="w-72 flex-shrink-0 bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden hidden lg:flex">
      <div className="p-4 border-b border-slate-200 dark:border-slate-700">
        <button
          onClick={drawing.start}
          disabled={drawing.drawing}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-olive-600 hover:bg-olive-700 disabled:bg-slate-400 text-white rounded-xl text-sm font-semibold transition-colors"
        >
          <Plus className="w-4 h-4" />
          Register New Grove
        </button>
      </div>

      <DrawingPanel drawing={drawing} />

      <div className="flex-1 overflow-y-auto">
        <GroveList {...list} />
      </div>

      {showLegend && <PinLegend />}
    </div>
  );
}
