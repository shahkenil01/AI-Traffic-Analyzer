import React, { useState, useRef, useCallback } from 'react';
import { VehicleData } from './types';
import { analyzeFrame } from './services/geminiService';
import { FileUpload } from './components/FileUpload';
import { VideoPlayer } from './components/VideoPlayer';
import { ResultsTable } from './components/ResultsTable';
import { exportToCsv } from './utils/fileUtils';
import { DownloadIcon, SpinnerIcon, CameraIcon, UploadIcon, SwitchIcon } from './components/Icons';

type Mode = 'initial' | 'upload' | 'live';

const LIVE_ANALYSIS_INTERVAL_MS = 6000; // 6 seconds for a safer margin (10 RPM)
const FILE_ANALYSIS_DELAY_MS = 4100; // ~14.6 RPM max, safely under 15 RPM limit

const App: React.FC = () => {
  const [mode, setMode] = useState<Mode>('initial');
  const [cameraId, setCameraId] = useState<string>('CAM-01');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);
  const [results, setResults] = useState<VehicleData[]>([]);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isLiveAnalysisRunning, setIsLiveAnalysisRunning] = useState<boolean>(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const analysisCancelled = useRef(false);
  const analysisInterval = useRef<number | null>(null);
  const liveFrameCount = useRef(0);

  const cleanup = () => {
    setVideoFile(null);
    setVideoUrl(null);
    setResults([]);
    setError(null);
    setProgress(0);
    setIsProcessing(false);
    setIsLiveAnalysisRunning(false);
    analysisCancelled.current = false;
    liveFrameCount.current = 0;
    if (analysisInterval.current) {
      clearInterval(analysisInterval.current);
      analysisInterval.current = null;
    }
    if (liveStream) {
      liveStream.getTracks().forEach(track => track.stop());
      setLiveStream(null);
    }
  };

  const handleModeChange = (newMode: Mode) => {
    cleanup();
    setMode(newMode);
  };

  const handleFileSelect = (file: File) => {
    cleanup();
    setMode('upload');
    setVideoFile(file);
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
  };
  
  const handleGenericError = (e: any, context: string) => {
    console.error(`Error during ${context}:`, e);
    if (e?.message && (e.message.includes('quota') || e.message.includes('429') || e.message.includes('rate limit'))) {
      setError('API rate limit exceeded. Please wait a moment and try again.');
    } else {
      setError(`An error occurred during ${context}. See console for details.`);
    }
  }

  const handleStartLiveFeed = async () => {
    cleanup();
    setMode('live');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      setLiveStream(stream);
    } catch (err) {
      console.error("Error accessing camera:", err);
      setError("Could not access camera. Please check permissions and try again.");
      setMode('initial');
    }
  };

  const handleAnalyzeVideoFile = useCallback(async () => {
    if (!videoRef.current || !videoFile) return;
    setIsProcessing(true);
    setResults([]);
    setError(null);
    setProgress(0);
    analysisCancelled.current = false;

    const video = videoRef.current;
    
    if (isNaN(video.duration)) {
        await new Promise(resolve => { video.onloadedmetadata = resolve; });
    }

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
        setError("Could not get canvas context");
        setIsProcessing(false);
        return;
    }
    
    const scale = Math.min(1, 720 / video.videoHeight);
    canvas.width = video.videoWidth * scale;
    canvas.height = video.videoHeight * scale;
    const duration = Math.floor(video.duration);

    for (let i = 0; i < duration; i++) {
        if (analysisCancelled.current) { break; }
        video.currentTime = i;
        await new Promise<void>(resolve => {
            const onSeeked = () => { video.removeEventListener('seeked', onSeeked); resolve(); }
            video.addEventListener('seeked', onSeeked);
        });

        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const base64Image = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];

        try {
            const frameTimestamp = new Date(i * 1000).toISOString().substr(14, 5);
            const data = await analyzeFrame(base64Image);
            if (data.length > 0) {
              const dataWithMeta = data.map(d => ({ ...d, timestamp: frameTimestamp, frame: i + 1, cameraId }));
              setResults(prev => [...prev, ...dataWithMeta]);
            }
            // Add a delay to avoid hitting API rate limits
            if (i < duration -1) {
              await new Promise(resolve => setTimeout(resolve, FILE_ANALYSIS_DELAY_MS));
            }
        } catch (e) {
            handleGenericError(e, `frame ${i + 1} analysis`);
            break; 
        }
        setProgress(Math.round(((i + 1) / duration) * 100));
    }
    setIsProcessing(false);
  }, [videoFile, cameraId]);
  
  const handleToggleLiveAnalysis = () => {
    if (isLiveAnalysisRunning) {
        // Stop analysis
        if (analysisInterval.current) clearInterval(analysisInterval.current);
        analysisInterval.current = null;
        setIsLiveAnalysisRunning(false);
    } else {
        // Start analysis
        if (!videoRef.current) return;
        setIsLiveAnalysisRunning(true);
        setError(null);
        setResults([]);

        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) {
            setError("Could not get canvas context");
            setIsLiveAnalysisRunning(false);
            return;
        }

        analysisInterval.current = window.setInterval(async () => {
            if (!videoRef.current) return;
            const video = videoRef.current;

            const scale = Math.min(1, 480 / video.videoHeight);
            canvas.width = video.videoWidth * scale;
            canvas.height = video.videoHeight * scale;
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            const base64Image = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];

            try {
                const frameTimestamp = new Date().toLocaleTimeString();
                liveFrameCount.current++;
                const data = await analyzeFrame(base64Image);

                if (data.length > 0) {
                    const dataWithMeta = data.map(d => ({ ...d, timestamp: frameTimestamp, frame: liveFrameCount.current, cameraId }));
                    setResults(prev => [...dataWithMeta, ...prev]);
                }
            } catch (e) {
                handleGenericError(e, 'live analysis');
                handleToggleLiveAnalysis(); // Stop on error
            }
        }, LIVE_ANALYSIS_INTERVAL_MS);
    }
  }


  const handleDownload = () => {
    const filename = (videoFile?.name.replace(/\.[^/.]+$/, "") || `live_analysis_${cameraId}`) + "_analysis";
    exportToCsv(results, filename);
  };
  
  const renderContent = () => {
    switch (mode) {
      case 'live':
        return (
          <>
            <VideoPlayer stream={liveStream} videoRef={videoRef} isLive />
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-6">
               <button onClick={handleToggleLiveAnalysis} className={`w-full sm:w-auto px-8 py-3 text-white font-semibold rounded-lg shadow-md focus:outline-none focus:ring-2 focus:ring-opacity-75 transition-transform transform hover:scale-105 ${isLiveAnalysisRunning ? 'bg-red-600 hover:bg-red-700 focus:ring-red-500' : 'bg-blue-600 hover:bg-blue-700 focus:ring-blue-500'}`}>
                {isLiveAnalysisRunning ? 'Stop Analysis' : 'Start Live Analysis'}
               </button>
            </div>
          </>
        );
      case 'upload':
        return (
          <>
            {!videoUrl && <FileUpload onFileSelect={handleFileSelect} disabled={isProcessing} />}
            {videoUrl && (
              <>
                <VideoPlayer videoUrl={videoUrl} videoRef={videoRef} />
                <div className="flex flex-col items-center justify-center gap-4 mt-6">
                  {!isProcessing ? (
                    <div className="text-center">
                      <button onClick={handleAnalyzeVideoFile} disabled={!videoFile} className="w-full sm:w-auto px-8 py-3 bg-blue-600 text-white font-semibold rounded-lg shadow-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 transition-transform transform hover:scale-105 disabled:bg-gray-500 disabled:cursor-not-allowed disabled:transform-none">
                        Analyze Video
                      </button>
                      <p className="text-xs text-gray-500 mt-2">
                        Note: Analysis is rate-limited and may take several minutes for longer videos.
                      </p>
                    </div>
                  ) : (
                    <button onClick={() => { analysisCancelled.current = true; setIsProcessing(false);}} className="w-full sm:w-auto px-8 py-3 bg-red-600 text-white font-semibold rounded-lg shadow-md hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-opacity-75 transition-transform transform hover:scale-105">
                      Cancel Analysis
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        );
      case 'initial':
      default:
        return (
          <div className="flex flex-col sm:flex-row gap-6 justify-center items-center mt-8">
            <button onClick={() => handleModeChange('upload')} className="flex flex-col items-center justify-center w-56 h-40 bg-gray-800 border-2 border-gray-600 rounded-lg hover:border-blue-500 hover:bg-gray-700 transition-colors transform hover:-translate-y-1">
              <UploadIcon className="w-12 h-12 mb-3 text-gray-400" />
              <span className="font-semibold text-lg">Upload Video File</span>
            </button>
            <button onClick={handleStartLiveFeed} className="flex flex-col items-center justify-center w-56 h-40 bg-gray-800 border-2 border-gray-600 rounded-lg hover:border-green-500 hover:bg-gray-700 transition-colors transform hover:-translate-y-1">
              <CameraIcon className="w-12 h-12 mb-3 text-gray-400" />
              <span className="font-semibold text-lg">Start Live Feed</span>
            </button>
          </div>
        );
    }
  };


  return (
    <div className="min-h-screen bg-gray-900 text-white p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto">
        <header className="text-center mb-10">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-cyan-500">
            AI Traffic Analyzer
          </h1>
          <p className="mt-3 max-w-2xl mx-auto text-lg text-gray-400">
            Upload a video or use a live camera to detect vehicles and license plates.
          </p>
        </header>

        <div className="max-w-lg mx-auto mb-8">
            <label htmlFor="camera-id" className="block text-sm font-medium text-gray-300 mb-2">Camera ID</label>
            <input type="text" id="camera-id" value={cameraId} onChange={(e) => setCameraId(e.target.value)} disabled={isProcessing || isLiveAnalysisRunning} className="bg-gray-700 border border-gray-600 text-white text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full p-2.5 disabled:opacity-50" placeholder="e.g., CAM-01" />
        </div>
        
        <main>
          {renderContent()}

          {(mode !== 'initial') && (
            <div className="flex items-center justify-center gap-4 mt-6">
                <button onClick={() => handleModeChange('initial')} disabled={isProcessing || isLiveAnalysisRunning} className="flex items-center gap-2 px-4 py-2 text-sm bg-gray-600 text-white font-semibold rounded-lg shadow-md hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-500 focus:ring-opacity-75 transition-transform transform hover:scale-105 disabled:bg-gray-500 disabled:cursor-not-allowed">
                  <SwitchIcon className="w-4 h-4"/>
                  Change Mode
                </button>
                 <button onClick={handleDownload} disabled={results.length === 0 || isProcessing || isLiveAnalysisRunning} className="flex items-center justify-center gap-2 px-6 py-3 bg-green-600 text-white font-semibold rounded-lg shadow-md hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-opacity-75 transition-transform transform hover:scale-105 disabled:bg-gray-500 disabled:cursor-not-allowed disabled:transform-none">
                    <DownloadIcon className="w-5 h-5" />
                    Download CSV
                </button>
            </div>
          )}

          {isProcessing && mode === 'upload' && (
            <div className="w-full max-w-2xl mx-auto mt-6">
                <div className="relative h-4 bg-gray-700 rounded-full overflow-hidden">
                    <div className="bg-gradient-to-r from-blue-500 to-cyan-400 h-4 rounded-full transition-all duration-300 ease-linear" style={{ width: `${progress}%` }}></div>
                </div>
                <span className="text-center block text-xs font-medium text-white mt-2">{progress}%</span>
            </div>
          )}
          
          {isLiveAnalysisRunning && <p className="text-center mt-4 text-green-400 animate-pulse">Live analysis is running...</p>}

          {error && (
            <div className="max-w-2xl mx-auto mt-6 p-4 text-center bg-red-900 border border-red-700 text-red-300 rounded-lg">
              <p><strong>Error:</strong> {error}</p>
            </div>
          )}

          {(results.length > 0 || (isProcessing && mode === 'upload') || isLiveAnalysisRunning) && (
              <div className="relative">
                <ResultsTable data={results} isProcessing={isProcessing && mode === 'upload'} />
              </div>
          )}

        </main>
      </div>
    </div>
  );
};

export default App;
