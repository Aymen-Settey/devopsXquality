import React from 'react';
import { MousePointer, X } from 'lucide-react';
import type { GroveDrawing } from './useGroveDrawing';

function DrawingInstructions({ drawing }: { drawing: GroveDrawing }) {
  return (
    <div className="p-4 bg-blue-50 dark:bg-blue-900/30 border-b border-slate-200 dark:border-slate-700">
      <div className="flex items-start gap-2">
        <MousePointer className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" />
        <div>
          <p className="text-sm font-medium text-blue-800 dark:text-blue-300">Drawing mode active</p>
          <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
            Click on the map to place vertices. Double-click to finish the polygon (minimum 3 points).
          </p>
        </div>
      </div>
      <button
        onClick={drawing.cancel}
        className="mt-2 text-xs text-red-600 dark:text-red-400 hover:underline"
      >
        Cancel
      </button>
    </div>
  );
}

function GroveNameForm({ drawing }: { drawing: GroveDrawing }) {
  return (
    <div className="p-4 bg-green-50 dark:bg-green-900/30 border-b border-slate-200 dark:border-slate-700 space-y-3">
      <p className="text-sm font-medium text-green-800 dark:text-green-300">
        Grove drawn ({drawing.vertices?.length} points)
      </p>
      <input
        type="text"
        value={drawing.name}
        onChange={(e) => drawing.setName(e.target.value)}
        placeholder="Enter grove name..."
        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-olive-500"
      />
      {drawing.errors.name && <p className="text-xs text-red-500 mt-1">{drawing.errors.name}</p>}
      <div className="flex gap-2">
        <button
          onClick={() => void drawing.save()}
          disabled={!drawing.name.trim()}
          className="flex-1 px-3 py-2 bg-olive-600 hover:bg-olive-700 disabled:bg-slate-400 text-white rounded-lg text-sm font-medium transition-colors"
        >
          Save
        </button>
        <button
          onClick={drawing.cancel}
          className="px-3 py-2 bg-slate-200 dark:bg-slate-600 hover:bg-slate-300 dark:hover:bg-slate-500 text-slate-700 dark:text-slate-200 rounded-lg text-sm font-medium transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function DrawingPanel({ drawing }: { drawing: GroveDrawing }) {
  if (drawing.vertices) return <GroveNameForm drawing={drawing} />;
  return drawing.drawing ? <DrawingInstructions drawing={drawing} /> : null;
}
