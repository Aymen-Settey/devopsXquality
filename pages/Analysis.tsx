import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, X, Scan, AlertCircle, CheckCircle2, Loader2, Info, FileDown, Sparkles, Calendar, Plus, ChevronUp, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { analyzeImageWithAI, confirmTreatmentPlan } from '../services/apiService';
import { auth } from '../firebaseConfig';
import { DiseasePrediction, AITreatmentStep } from '../types';
import { LocationPicker } from '../components/LocationPicker';
import { exportAnalysisReport } from '../utils/exportPdf';

export const Analysis: React.FC = () => {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<DiseasePrediction | null>(null);
  const [location, setLocation] = useState<{ lat: number; lng: number; groveId?: string } | null>(null);
  const [smartRec, setSmartRec] = useState<{ text: string; source: string } | null>(null);
  const [loadingSmartRec, setLoadingSmartRec] = useState(false);
  const [aiSteps, setAiSteps] = useState<AITreatmentStep[]>([]);
  const [aiContext, setAiContext] = useState<any>(null);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [confirmingPlan, setConfirmingPlan] = useState(false);
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result as string);
        setResult(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedFile) return;

    const user = auth.currentUser;
    if (!user) {
      toast.error('Please log in to perform analysis.');
      return;
    }

    setIsAnalyzing(true);

    try {
      const analysisResult = await analyzeImageWithAI(selectedFile, user.uid, location);
      setResult(analysisResult);
      toast.success('Analysis saved to your history.');
    } catch (error) {
      console.error(error);
      toast.error('Analysis failed. Please ensure the backend is running.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const clearImage = () => {
    setSelectedImage(null);
    setSelectedFile(null);
    setResult(null);
    setLocation(null);
    setSmartRec(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleStartTreatmentPlan = () => {
    // Steps already loaded from AI Advice call — just open the modal instantly
    if (aiSteps.length > 0) {
      setPlanModalOpen(true);
    } else {
      toast.info('Click "AI Advice" first to generate treatment steps.');
    }
  };

  return (
    <div className="h-full flex flex-col p-4 md:p-6 max-w-7xl mx-auto w-full gap-6">
      <div className="flex-none">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">AI Disease Diagnosis</h2>
        <p className="text-slate-500 dark:text-slate-400 mt-1">
          Upload an olive leaf image for instant disease detection.
        </p>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload Section */}
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden h-full max-h-[calc(100vh-12rem)] lg:max-h-none">
          <div className="p-4 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center bg-slate-50 dark:bg-slate-900/50">
            <h3 className="font-semibold text-slate-700 dark:text-slate-200">Input Image</h3>
            {selectedImage && (
              <button
                onClick={clearImage}
                className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 text-slate-400 hover:text-red-500 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="flex-1 p-4 flex flex-col min-h-0 overflow-y-auto">
            {selectedImage ? (
              <div className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900/5 dark:bg-black/20 flex-1 flex items-center justify-center min-h-[200px]">
                <img
                  src={selectedImage}
                  alt="Upload preview"
                  className="max-w-full max-h-full object-contain"
                />
              </div>
            ) : (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-lg flex flex-col items-center justify-center cursor-pointer hover:border-olive-500 dark:hover:border-olive-500 hover:bg-olive-50 dark:hover:bg-olive-900/10 transition-colors min-h-[200px]"
              >
                <div className="bg-olive-100 dark:bg-olive-900/30 p-4 rounded-full mb-3 text-olive-600 dark:text-olive-400">
                  <Upload className="w-8 h-8" />
                </div>
                <p className="font-medium text-slate-700 dark:text-slate-200">Click to upload image</p>
                <p className="text-sm text-slate-400 mt-1">JPG, PNG supported</p>
              </div>
            )}
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept="image/*"
              onChange={handleFileSelect}
            />
          </div>

          {/* Location Picker */}
          {selectedImage && (
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-700">
              <LocationPicker onLocationSelect={setLocation} selectedLocation={location} />
            </div>
          )}

          <div className="p-4 border-t border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
            <button
              onClick={handleAnalyze}
              disabled={!selectedImage || isAnalyzing}
              className={`w-full py-2.5 rounded-lg font-semibold flex items-center justify-center gap-2 transition-all ${!selectedImage || isAnalyzing
                  ? 'bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                  : 'bg-olive-600 hover:bg-olive-700 text-white shadow-sm hover:shadow active:scale-[0.98]'
                }`}
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Scan className="w-5 h-5" />
                  Run Analysis
                </>
              )}
            </button>
          </div>
        </div>

        {/* Results Section */}
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden h-full max-h-[calc(100vh-12rem)] lg:max-h-none">
          <div className="p-4 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
            <h3 className="font-semibold text-slate-700 dark:text-slate-200">Analysis Results</h3>
          </div>

          <div className="flex-1 overflow-y-auto p-4 md:p-6 min-h-0">
            {isAnalyzing ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8">
                <div className="relative w-16 h-16 mb-4">
                  <div className="absolute inset-0 rounded-full border-4 border-slate-100 dark:border-slate-700"></div>
                  <div className="absolute inset-0 rounded-full border-4 border-olive-500 border-t-transparent animate-spin"></div>
                </div>
                <h4 className="text-lg font-medium text-slate-900 dark:text-white">Analyzing Image</h4>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Please wait while our model processes the visual data...</p>
              </div>
            ) : result ? (
              <div className="space-y-6">
                {/* Result Header */}
                <div className={`p-4 rounded-xl border ${result.diseaseName.toLowerCase() === 'healthy'
                    ? 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-900/30'
                    : 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-900/30'
                  }`}>
                  <div className="flex items-start gap-4">
                    <div className={`p-2 rounded-full flex-shrink-0 ${result.diseaseName.toLowerCase() === 'healthy'
                        ? 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400'
                        : 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400'
                      }`}>
                      {result.diseaseName.toLowerCase() === 'healthy'
                        ? <CheckCircle2 className="w-6 h-6" />
                        : <AlertCircle className="w-6 h-6" />
                      }
                    </div>
                    <div>
                      <h4 className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
                        {result.diseaseName}
                      </h4>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-sm">
                        <span className="font-medium text-slate-600 dark:text-slate-400">
                          Confidence: <span className="text-slate-900 dark:text-white">{(result.confidence * 100).toFixed(1)}%</span>
                        </span>
                        <span className={`font-medium ${result.severity === 'High' ? 'text-red-600 dark:text-red-400' :
                            result.severity === 'Medium' ? 'text-orange-600 dark:text-orange-400' :
                              'text-green-600 dark:text-green-400'
                          }`}>
                          Severity: {result.severity}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Description */}
                <div>
                  <h5 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white mb-2">
                    <Info className="w-4 h-4 text-slate-400" />
                    Observation
                  </h5>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/30 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                    {result.description}
                  </p>
                </div>

                {/* Export Report */}
                <div className="flex gap-2">
                  <button
                    onClick={() => exportAnalysisReport(result, (result as any).imageUrl, location, smartRec)}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors text-sm font-medium"
                  >
                    <FileDown className="w-4 h-4" />
                    Export PDF
                  </button>
                  <button
                    onClick={async () => {
                      setLoadingSmartRec(true);
                      try {
                        const fd = new FormData();
                        fd.append('diseaseName', result.diseaseName);
                        fd.append('confidence', String(result.confidence));
                        fd.append('severity', result.severity);
                        if (location?.lat) fd.append('lat', String(location.lat));
                        if (location?.lng) fd.append('lon', String(location.lng));
                        if (location?.groveId) fd.append('groveId', location.groveId);
                        const res = await fetch('http://localhost:8000/smart-recommendation', {
                          method: 'POST', body: fd,
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.detail);
                        setSmartRec({ text: data.recommendation, source: data.source });
                        // Store AI-generated steps for treatment plan (same call, no second API needed)
                        if (data.steps && data.steps.length > 0) {
                          setAiSteps(data.steps);
                          setAiContext(data.context || null);
                        }
                      } catch (err) {
                        console.error(err);
                        toast.error('Failed to get AI recommendation.');
                      } finally {
                        setLoadingSmartRec(false);
                      }
                    }}
                    disabled={loadingSmartRec}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:bg-purple-400 text-white transition-colors text-sm font-medium"
                  >
                    {loadingSmartRec ? (
                      <><Loader2 className="w-4 h-4 animate-spin" /> Thinking...</>
                    ) : (
                      <><Sparkles className="w-4 h-4" /> AI Advice</>
                    )}
                  </button>
                </div>

                {/* Start Treatment Plan — only when smartRec exists */}
                {result && result.diseaseName.toLowerCase() !== 'healthy' && location?.groveId && smartRec && (
                  <button
                    onClick={handleStartTreatmentPlan}
                    disabled={generatingPlan}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-olive-600 hover:bg-olive-700 disabled:bg-olive-400 text-white transition-colors text-sm font-medium"
                  >
                    {generatingPlan ? (
                      <><Loader2 className="w-4 h-4 animate-spin" /> Generating Plan...</>
                    ) : (
                      <><Calendar className="w-4 h-4" /> Start Treatment Plan</>
                    )}
                  </button>
                )}

                {/* Gemini Smart Recommendation */}
                {smartRec && (
                  <div className="p-4 rounded-xl bg-purple-50 dark:bg-purple-900/10 border border-purple-200 dark:border-purple-900/30">
                    <h5 className="flex items-center gap-2 text-sm font-semibold text-purple-800 dark:text-purple-300 mb-2">
                      <Sparkles className="w-4 h-4" />
                      {smartRec.source === 'gemini' ? 'Gemini AI' : 'Expert'} Recommendation
                    </h5>
                    <div
                      className="text-sm text-purple-900 dark:text-purple-200 leading-relaxed [&>p]:mb-2 [&>strong]:font-bold [&>strong]:text-purple-800 [&>strong]:dark:text-purple-200"
                      dangerouslySetInnerHTML={{
                        __html: smartRec.text
                          .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                          .replace(/\n/g, '<br/>')
                      }}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center opacity-40 p-8">
                <Scan className="w-16 h-16 text-slate-300 dark:text-slate-600 mb-3" />
                <p className="text-slate-500 dark:text-slate-400 font-medium">No results to display</p>
                <p className="text-sm text-slate-400 mt-1">Upload and analyze an image to see details</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* AI Treatment Plan Review Modal */}
      {planModalOpen && aiSteps.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg mx-4 max-h-[85vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-700">
              <h3 className="text-lg font-bold text-slate-800 dark:text-white">
                AI Treatment Plan
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                {result?.diseaseName} at {location?.groveId || 'your grove'}
              </p>
              {aiContext?.weather && (
                <div className="flex gap-3 mt-2 text-xs text-slate-400">
                  <span>{aiContext.weather.temp}&deg;C</span>
                  <span>{aiContext.weather.humidity}% humidity</span>
                  <span>{aiContext.season}</span>
                </div>
              )}
            </div>

            {/* Steps list - scrollable, editable */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {aiSteps.map((step, idx) => (
                <div key={idx} className="bg-slate-50 dark:bg-slate-700/50 rounded-xl p-3 border border-slate-200 dark:border-slate-600">
                  <div className="flex items-start gap-2">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-olive-500 text-white text-xs font-bold flex items-center justify-center mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="flex-1 space-y-2">
                      <input
                        value={step.title}
                        onChange={(e) => {
                          const updated = [...aiSteps];
                          updated[idx] = { ...updated[idx], title: e.target.value };
                          setAiSteps(updated);
                        }}
                        className="w-full text-sm font-semibold bg-transparent border-b border-transparent hover:border-slate-300 focus:border-olive-500 focus:outline-none text-slate-800 dark:text-white py-0.5"
                      />
                      <textarea
                        value={step.description}
                        onChange={(e) => {
                          const updated = [...aiSteps];
                          updated[idx] = { ...updated[idx], description: e.target.value };
                          setAiSteps(updated);
                        }}
                        rows={2}
                        className="w-full text-xs bg-transparent border border-slate-200 dark:border-slate-600 rounded-lg p-2 text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-olive-500 resize-none"
                      />
                      <div className="flex items-center gap-3">
                        <input
                          type="number"
                          value={step.dayOffset}
                          onChange={(e) => {
                            const updated = [...aiSteps];
                            updated[idx] = { ...updated[idx], dayOffset: parseInt(e.target.value) || 0 };
                            setAiSteps(updated);
                          }}
                          className="w-20 text-xs border border-slate-200 dark:border-slate-600 rounded px-2 py-1 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                        />
                        <span className="text-xs text-slate-400">days from today</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          step.priority === 'high' ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' :
                          step.priority === 'medium' ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400' :
                          'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                        }`}>{step.priority}</span>
                      </div>
                    </div>

                    {/* Reorder + delete */}
                    <div className="flex flex-col gap-1 flex-shrink-0">
                      {idx > 0 && (
                        <button onClick={() => {
                          const updated = [...aiSteps];
                          [updated[idx-1], updated[idx]] = [updated[idx], updated[idx-1]];
                          setAiSteps(updated);
                        }} className="p-0.5 text-slate-300 hover:text-slate-500"><ChevronUp className="w-3.5 h-3.5" /></button>
                      )}
                      {idx < aiSteps.length - 1 && (
                        <button onClick={() => {
                          const updated = [...aiSteps];
                          [updated[idx], updated[idx+1]] = [updated[idx+1], updated[idx]];
                          setAiSteps(updated);
                        }} className="p-0.5 text-slate-300 hover:text-slate-500"><ChevronDown className="w-3.5 h-3.5" /></button>
                      )}
                      <button onClick={() => setAiSteps(aiSteps.filter((_, i) => i !== idx))} className="p-0.5 text-slate-300 hover:text-red-500"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Add step button */}
              <button
                onClick={() => setAiSteps([...aiSteps, { title: 'New step', description: '', dayOffset: (aiSteps[aiSteps.length-1]?.dayOffset || 0) + 7, priority: 'medium' }])}
                className="w-full py-2 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-600 text-sm text-slate-400 hover:text-olive-500 hover:border-olive-500 transition-colors flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Add Step
              </button>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-700 flex gap-3">
              <button
                onClick={() => { setPlanModalOpen(false); setAiSteps([]); setAiContext(null); }}
                className="flex-1 py-2.5 rounded-lg border border-slate-200 dark:border-slate-600 text-sm font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const user = auth.currentUser;
                  if (!user || !location?.groveId || !result) return;
                  setConfirmingPlan(true);
                  try {
                    await confirmTreatmentPlan(user.uid, location.groveId, result.diseaseName, result.analysisId, location.lat, location.lng, aiSteps);
                    setPlanModalOpen(false);
                    setAiSteps([]);
                    toast.success('Treatment plan saved.');
                    navigate('/treatments');
                  } catch (err) {
                    console.error(err);
                    toast.error('Failed to save plan.');
                  } finally {
                    setConfirmingPlan(false);
                  }
                }}
                disabled={confirmingPlan || aiSteps.length === 0}
                className="flex-1 py-2.5 rounded-lg bg-olive-600 hover:bg-olive-700 text-white text-sm font-semibold disabled:bg-slate-300 flex items-center justify-center gap-1.5"
              >
                {confirmingPlan ? 'Saving...' : `Confirm ${aiSteps.length} Steps`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
