import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, Camera as CameraIcon, Heart, Video, Loader2, Key } from 'lucide-react';
import { CameraView } from './components/CameraView';
import { LiveInteraction } from './components/LiveInteraction';
import { identifyToy, generateToyVideo, ToyProfile } from './services/gemini';

type AppState = 'IDLE' | 'CAPTURING' | 'IDENTIFYING' | 'READY' | 'GENERATING_VIDEO' | 'LIVE';

declare global {
  interface Window {
    aistudio: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

export default function App() {
  const [state, setState] = useState<AppState>('IDLE');
  const [toy, setToy] = useState<ToyProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = useState<boolean>(false);

  useEffect(() => {
    const checkApiKey = async () => {
      const selected = await window.aistudio.hasSelectedApiKey();
      setHasApiKey(selected);
    };
    checkApiKey();
  }, []);

  const handleSelectKey = async () => {
    await window.aistudio.openSelectKey();
    setHasApiKey(true);
  };

  const handleCapture = async (base64: string) => {
    setState('IDENTIFYING');
    setError(null);
    try {
      const profile = await identifyToy(base64);
      setToy(profile);
      setState('READY');
    } catch (err) {
      console.error("Identification error:", err);
      setError("Oops! I couldn't quite see your friend. Let's try again!");
      setState('CAPTURING');
    }
  };

  const handleAnimate = async () => {
    if (!toy) return;
    setState('GENERATING_VIDEO');
    try {
      const videoUrl = await generateToyVideo(toy);
      if (videoUrl) {
        setToy({ ...toy, characterVideoUrl: videoUrl });
      }
      setState('READY');
    } catch (err) {
      console.error("Video generation error:", err);
      setError("Magic video failed. Let's try again!");
      setState('READY');
    }
  };

  if (!hasApiKey) {
    return (
      <div className="min-h-screen relative overflow-hidden flex flex-col items-center justify-center p-6 text-white">
        <div className="fixed inset-0 atmosphere pointer-events-none" />
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative z-10 glass-panel p-12 text-center max-w-md space-y-8"
        >
          <div className="w-20 h-20 bg-orange-500/20 rounded-full flex items-center justify-center mx-auto">
            <Key className="w-10 h-10 text-orange-500" />
          </div>
          <div className="space-y-4">
            <h1 className="text-4xl font-serif italic">Magic Key Needed</h1>
            <p className="text-white/60 leading-relaxed">
              To bring your toys to life with high-quality video, you'll need to select a paid Google Cloud API key.
            </p>
            <a 
              href="https://ai.google.dev/gemini-api/docs/billing" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-orange-400 text-sm hover:underline block"
            >
              Learn about API billing
            </a>
          </div>
          <button
            onClick={handleSelectKey}
            className="w-full py-4 bg-orange-500 hover:bg-orange-600 rounded-xl text-lg font-medium shadow-xl transition-all hover:scale-[1.02]"
          >
            Select API Key
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative overflow-hidden flex flex-col items-center justify-center p-6">
      {/* Magical Background */}
      <div className="fixed inset-0 atmosphere pointer-events-none" />

      <main className="relative z-10 w-full max-w-4xl">
        <AnimatePresence mode="wait">
          {state === 'IDLE' && (
            <motion.div
              key="idle"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="text-center space-y-8"
            >
              <div className="space-y-4">
                <motion.div
                  animate={{ rotate: [0, 10, -10, 0] }}
                  transition={{ duration: 4, repeat: Infinity }}
                  className="inline-block"
                >
                  <Sparkles className="w-16 h-16 text-orange-400 mx-auto" />
                </motion.div>
                <h1 className="text-6xl md:text-8xl font-serif italic tracking-tight">
                  ToyPal <span className="text-orange-500">Live</span>
                </h1>
                <p className="text-xl text-white/60 max-w-lg mx-auto font-light leading-relaxed">
                  Bring your favorite stuffed animal to life. Take a picture to start your magical journey.
                </p>
              </div>

              <button
                onClick={() => setState('CAPTURING')}
                className="group relative px-12 py-5 bg-orange-500 hover:bg-orange-600 rounded-full text-xl font-medium shadow-2xl transition-all hover:scale-105 active:scale-95"
              >
                <span className="flex items-center gap-3">
                  <CameraIcon className="w-6 h-6" />
                  Start the Magic
                </span>
                <div className="absolute -inset-1 bg-orange-500/20 blur-xl rounded-full group-hover:bg-orange-500/40 transition-all" />
              </button>
            </motion.div>
          )}

          {(state === 'CAPTURING' || state === 'IDENTIFYING') && (
            <motion.div
              key="capturing"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="space-y-8"
            >
              <div className="text-center space-y-2">
                <h2 className="text-3xl font-serif italic">Show me your friend!</h2>
                <p className="text-white/50">Hold your stuffed animal in front of the camera</p>
              </div>
              
              <CameraView 
                onCapture={handleCapture} 
                isProcessing={state === 'IDENTIFYING'} 
              />

              {error && (
                <p className="text-red-400 text-center animate-bounce">{error}</p>
              )}
            </motion.div>
          )}

          {state === 'READY' && toy && (
            <motion.div
              key="ready"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.1 }}
              className="max-w-2xl mx-auto glass-panel overflow-hidden shadow-2xl"
            >
              <div className="grid md:grid-cols-[1.2fr_1fr] gap-0">
                <div className="relative aspect-square md:aspect-auto bg-black/20">
                  {toy.characterVideoUrl ? (
                    <video 
                      src={toy.characterVideoUrl} 
                      autoPlay 
                      loop 
                      muted 
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  ) : toy.characterImageUrl ? (
                    <img 
                      src={toy.characterImageUrl} 
                      alt={toy.name} 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full bg-orange-500/10 flex items-center justify-center">
                      <Heart className="w-24 h-24 text-orange-500/20" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent md:hidden" />
                </div>

                <div className="p-8 md:p-10 flex flex-col justify-center space-y-6">
                  <div className="space-y-2">
                    <motion.div
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.3 }}
                    >
                      <h2 className="text-5xl font-serif italic text-orange-400">{toy.name}</h2>
                      <p className="text-lg text-white/60 italic">"{toy.personality}"</p>
                    </motion.div>
                  </div>

                  <p className="text-white/70 font-light leading-relaxed">
                    {toy.description}
                  </p>

                  <div className="pt-4 space-y-4">
                    <div className="flex flex-wrap gap-4">
                      {toy.greetingAudio && (
                        <button
                          onClick={async () => {
                            try {
                              const audioContext = new AudioContext({ sampleRate: 24000 });
                              const binaryString = atob(toy.greetingAudio!);
                              const bytes = new Uint8Array(binaryString.length);
                              for (let i = 0; i < binaryString.length; i++) {
                                bytes[i] = binaryString.charCodeAt(i);
                              }
                              const pcmData = new Int16Array(bytes.buffer);
                              const buffer = audioContext.createBuffer(1, pcmData.length, 24000);
                              const channelData = buffer.getChannelData(0);
                              for (let i = 0; i < pcmData.length; i++) {
                                channelData[i] = pcmData[i] / 0x7FFF;
                              }
                              const source = audioContext.createBufferSource();
                              source.buffer = buffer;
                              source.connect(audioContext.destination);
                              source.start();
                            } catch (err) {
                              console.error("Error playing greeting:", err);
                            }
                          }}
                          className="flex items-center gap-2 text-orange-400 hover:text-orange-300 transition-colors group"
                        >
                          <div className="p-2 bg-orange-500/10 rounded-full group-hover:bg-orange-500/20">
                            <Sparkles className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-medium uppercase tracking-widest">Hear Voice</span>
                        </button>
                      )}

                      {!toy.characterVideoUrl && (
                        <button
                          onClick={handleAnimate}
                          className="flex items-center gap-2 text-emerald-400 hover:text-emerald-300 transition-colors group"
                        >
                          <div className="p-2 bg-emerald-500/10 rounded-full group-hover:bg-emerald-500/20">
                            <Video className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-medium uppercase tracking-widest">Animate with Veo</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col gap-3">
                      <button
                        onClick={() => setState('LIVE')}
                        className="w-full py-4 bg-orange-500 hover:bg-orange-600 rounded-xl text-lg font-medium shadow-lg transition-all hover:scale-[1.02] active:scale-95"
                      >
                        Start Talking
                      </button>
                      <button
                        onClick={() => setState('CAPTURING')}
                        className="w-full py-3 bg-white/5 hover:bg-white/10 rounded-xl text-white/40 text-sm transition-all"
                      >
                        Try another toy
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {state === 'GENERATING_VIDEO' && (
            <motion.div
              key="generating"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="text-center space-y-8"
            >
              <div className="relative w-32 h-32 mx-auto">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                  className="absolute inset-0 border-4 border-orange-500/20 border-t-orange-500 rounded-full"
                />
                <div className="absolute inset-0 flex items-center justify-center">
                  <Video className="w-10 h-10 text-orange-500 animate-pulse" />
                </div>
              </div>
              <div className="space-y-4">
                <h2 className="text-4xl font-serif italic">Creating Magic...</h2>
                <p className="text-white/60 max-w-md mx-auto">
                  Veo is turning your photo into a living, breathing character. This usually takes about a minute.
                </p>
                <div className="flex justify-center gap-2">
                  {[0, 1, 2].map(i => (
                    <motion.div
                      key={i}
                      animate={{ scale: [1, 1.5, 1], opacity: [0.3, 1, 0.3] }}
                      transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }}
                      className="w-2 h-2 bg-orange-500 rounded-full"
                    />
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {state === 'LIVE' && toy && (
            <LiveInteraction 
              toy={toy} 
              onClose={() => setState('IDLE')} 
            />
          )}
        </AnimatePresence>
      </main>

      {/* Footer Decoration */}
      <footer className="fixed bottom-8 left-0 right-0 text-center pointer-events-none opacity-30">
        <p className="text-xs uppercase tracking-[0.3em] font-light">
          Powered by Gemini Multimodal Live
        </p>
      </footer>
    </div>
  );
}
