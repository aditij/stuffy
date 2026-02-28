import React, { useEffect, useRef, useState } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";
import { motion, AnimatePresence } from 'motion/react';
import { Mic, MicOff, Video, VideoOff, X, Volume2, VolumeX } from 'lucide-react';
import { ToyProfile } from '../services/gemini';

interface LiveInteractionProps {
  toy: ToyProfile;
  onClose: () => void;
}

export const LiveInteraction: React.FC<LiveInteractionProps> = ({ toy, onClose }) => {
  const [isConnected, setIsConnected] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(false); // Default to off
  const [isAudioOutputEnabled, setIsAudioOutputEnabled] = useState(true);
  const [toyStatus, setToyStatus] = useState<string>("Connecting...");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [userVolume, setUserVolume] = useState(0);
  const [debugInfo, setDebugInfo] = useState<string>("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sessionRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioQueue = useRef<Int16Array[]>([]);
  const isPlaying = useRef(false);

  useEffect(() => {
    const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
    const ai = new GoogleGenAI({ apiKey });
    
    const setupLive = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480 },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        const audioContext = new AudioContext({ sampleRate: 16000 });
        audioContextRef.current = audioContext;
        
        const resumeAudio = async () => {
          if (audioContext.state === 'suspended') {
            await audioContext.resume();
          }
        };
        window.addEventListener('click', resumeAudio);
        window.addEventListener('touchstart', resumeAudio);

        const sessionPromise = ai.live.connect({
          model: "gemini-2.5-flash-native-audio-preview-09-2025",
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: toy.voice } },
            },
            systemInstruction: `You are ${toy.name}, a friendly and magical stuffed animal. 
            Personality: ${toy.personality}. 
            Description: ${toy.description}.
            
            IMPORTANT: You can see the user and their room through the camera IF they enable it. 
            If video is enabled, be aware of your surroundings. If the user shows you something or you notice something in their room, comment on it naturally. 
            Make the child feel like you are really there with them. 
            Keep your language simple, warm, and encouraging for a child. 
            Always stay in character as ${toy.name}.`,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
          callbacks: {
            onopen: () => {
              setIsConnected(true);
              setToyStatus(`${toy.name} is here!`);
              startStreaming(sessionPromise);
            },
            onmessage: async (message: LiveServerMessage) => {
              // Handle transcriptions for debugging
              if (message.serverContent?.modelTurn?.parts) {
                for (const part of message.serverContent.modelTurn.parts) {
                  if (part.text) {
                    setDebugInfo(prev => `AI: ${part.text}\n${prev.split('\n').slice(0, 5).join('\n')}`);
                  }
                  if (part.inlineData?.data) {
                    const base64Audio = part.inlineData.data;
                    const audioData = base64ToUint8Array(base64Audio);
                    const pcmData = new Int16Array(audioData.buffer);
                    audioQueue.current.push(pcmData);
                    if (!isPlaying.current) {
                      playNextChunk();
                    }
                  }
                }
              }

              if (message.serverContent?.interrupted) {
                audioQueue.current = [];
                isPlaying.current = false;
                setIsSpeaking(false);
                setDebugInfo(prev => `[Interrupted]\n${prev}`);
              }

              // Handle user transcription
              const userTranscription = (message as any).serverContent?.inputAudioTranscription?.text;
              if (userTranscription) {
                setDebugInfo(prev => `You: ${userTranscription}\n${prev.split('\n').slice(0, 5).join('\n')}`);
              }
            },
            onclose: () => {
              setIsConnected(false);
              setToyStatus("Disconnected");
            },
            onerror: (err) => {
              console.error("Live API Error:", err);
              setToyStatus("Error connecting");
              setDebugInfo(prev => `Error: ${err.message || 'Unknown'}\n${prev}`);
            }
          }
        });

        sessionRef.current = await sessionPromise;
      } catch (err) {
        console.error("Setup error:", err);
        setToyStatus("Failed to start");
        setDebugInfo(prev => prev + "\nSetup error: " + JSON.stringify(err));
      }
    };

    setupLive();

    return () => {
      streamRef.current?.getTracks().forEach(t => t.stop());
      sessionRef.current?.close();
      audioContextRef.current?.close();
    };
  }, [toy]);

  const startStreaming = (sessionPromise: Promise<any>) => {
    // Audio streaming - Input rate is 16000
    const audioContext = audioContextRef.current!;
    const source = audioContext.createMediaStreamSource(streamRef.current!);
    const processor = audioContext.createScriptProcessor(4096, 1, 1);

    processor.onaudioprocess = (e) => {
      if (isMuted || !isConnected) {
        setUserVolume(0);
        return;
      }
      const inputData = e.inputBuffer.getChannelData(0);
      
      // Calculate volume for visualization
      let sum = 0;
      for (let i = 0; i < inputData.length; i++) {
        sum += inputData[i] * inputData[i];
      }
      const volume = Math.sqrt(sum / inputData.length);
      setUserVolume(volume);

      const pcmData = new Int16Array(inputData.length);
      for (let i = 0; i < inputData.length; i++) {
        pcmData[i] = Math.max(-1, Math.min(1, inputData[i])) * 0x7FFF;
      }
      
      const uint8Array = new Uint8Array(pcmData.buffer);
      let binary = '';
      const len = uint8Array.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(uint8Array[i]);
      }
      const base64 = btoa(binary);

      sessionPromise.then(session => {
        if (session && isConnected) {
          session.sendRealtimeInput({
            media: { data: base64, mimeType: 'audio/pcm;rate=16000' }
          });
        }
      });
    };

    source.connect(processor);
    processor.connect(audioContext.destination);

    // Video streaming
    const sendFrame = () => {
      if (!isVideoEnabled || !isConnected) {
        requestAnimationFrame(sendFrame);
        return;
      }
      if (videoRef.current && canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          ctx.drawImage(videoRef.current, 0, 0, 320, 240);
          const base64 = canvasRef.current.toDataURL('image/jpeg', 0.5).split(',')[1];
          sessionPromise.then(session => {
            if (session && isConnected) {
              session.sendRealtimeInput({
                media: { data: base64, mimeType: 'image/jpeg' }
              });
            }
          });
        }
      }
      setTimeout(sendFrame, 1000);
    };
    sendFrame();
  };

  const playNextChunk = async () => {
    if (audioQueue.current.length === 0 || !isAudioOutputEnabled) {
      isPlaying.current = false;
      setIsSpeaking(false);
      return;
    }

    const audioContext = audioContextRef.current!;
    if (audioContext.state === 'suspended') {
      await audioContext.resume();
    }

    isPlaying.current = true;
    setIsSpeaking(true);
    const pcmData = audioQueue.current.shift()!;
    const buffer = audioContext.createBuffer(1, pcmData.length, 24000); // Output rate is 24000
    const channelData = buffer.getChannelData(0);

    for (let i = 0; i < pcmData.length; i++) {
      channelData[i] = pcmData[i] / 0x7FFF;
    }

    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(audioContext.destination);
    source.onended = playNextChunk;
    source.start();
  };

  const base64ToUint8Array = (base64: string) => {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 backdrop-blur-md p-4 md:p-8">
      <div className="relative w-full max-w-4xl aspect-video rounded-[2rem] overflow-hidden glass-panel shadow-2xl border-white/10">
        {/* Video or Character Image */}
        <AnimatePresence mode="wait">
          {isVideoEnabled ? (
            <motion.video 
              key="video"
              ref={videoRef} 
              autoPlay 
              playsInline 
              muted 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full h-full object-cover"
            />
          ) : (
            <motion.div 
              key="character"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full h-full relative"
            >
              {toy.characterImageUrl ? (
                <img 
                  src={toy.characterImageUrl} 
                  alt={toy.name} 
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full bg-zinc-900 flex items-center justify-center">
                  <Volume2 className="w-24 h-24 text-white/10" />
                </div>
              )}
              <div className="absolute inset-0 bg-black/20 backdrop-blur-[2px]" />
            </motion.div>
          )}
        </AnimatePresence>

        <canvas ref={canvasRef} width={320} height={240} className="hidden" />

        {/* Overlay Info */}
        <div className="absolute top-6 left-6 right-6 flex justify-between items-start pointer-events-none">
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="glass-panel px-6 py-3 pointer-events-auto"
          >
            <h2 className="text-2xl font-serif italic text-orange-400">{toy.name}</h2>
            <p className="text-xs uppercase tracking-widest text-white/50">{toyStatus}</p>
          </motion.div>

          <button 
            onClick={onClose}
            className="p-3 bg-white/10 hover:bg-white/20 rounded-full backdrop-blur-md transition-colors pointer-events-auto"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Controls */}
        <div className="absolute bottom-8 left-0 right-0 flex justify-center items-center gap-6 pointer-events-none">
          <div className="flex items-center gap-4 glass-panel p-3 pointer-events-auto">
            <button
              onClick={() => setIsMuted(!isMuted)}
              className={`p-4 rounded-full transition-all ${isMuted ? 'bg-red-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white'}`}
            >
              {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>
            
            <button
              onClick={() => setIsVideoEnabled(!isVideoEnabled)}
              className={`p-4 rounded-full transition-all ${!isVideoEnabled ? 'bg-red-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white'}`}
            >
              {!isVideoEnabled ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
            </button>

            <button
              onClick={() => setIsAudioOutputEnabled(!isAudioOutputEnabled)}
              className={`p-4 rounded-full transition-all ${!isAudioOutputEnabled ? 'bg-red-500 text-white' : 'bg-white/10 hover:bg-white/20 text-white'}`}
            >
              {!isAudioOutputEnabled ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Visual Feedback for Speaking */}
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 flex gap-1 items-end h-12">
          {[...Array(7)].map((_, i) => (
            <motion.div
              key={i}
              animate={{ 
                height: isSpeaking 
                  ? [8, 40, 8] 
                  : isConnected && !isMuted 
                    ? [8, 8 + (userVolume * 100), 8] 
                    : 8 
              }}
              transition={{ 
                duration: isSpeaking ? 0.5 : 0.1, 
                repeat: Infinity, 
                delay: i * 0.05 
              }}
              className={`w-1.5 rounded-full transition-colors duration-300 ${
                isSpeaking ? 'bg-orange-500 shadow-[0_0_10px_rgba(249,115,22,0.5)]' : 'bg-white/20'
              }`}
            />
          ))}
        </div>
      </div>
      
      <div className="mt-8 max-w-2xl w-full text-center space-y-4">
        <p className="text-white/60 text-sm italic">
          "Talk to {toy.name}! You can show {toy.name} things in your room, ask questions, or just say hi."
        </p>
        
        {/* Debug Info / Transcription - Now visible to help user see if it's working */}
        <div className="glass-panel p-4 min-h-[100px] text-left">
          <p className="text-[10px] uppercase tracking-widest text-white/30 mb-2">Live Transcription</p>
          <pre className="text-xs font-mono text-white/70 whitespace-pre-wrap break-words">
            {debugInfo || "Waiting for you to speak..."}
          </pre>
        </div>

        {/* Manual Resume Button for stuck audio */}
        <button 
          onClick={() => {
            audioContextRef.current?.resume();
            setDebugInfo(prev => `[Audio Resumed]\n${prev}`);
          }}
          className="text-[10px] uppercase tracking-widest text-white/20 hover:text-white/40 transition-colors"
        >
          Audio stuck? Click here to wake up {toy.name}
        </button>
      </div>
    </div>
  );
};
