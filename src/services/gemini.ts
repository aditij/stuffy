import { GoogleGenAI, Type, Modality } from "@google/genai";

export interface ToyProfile {
  name: string;
  personality: string;
  voice: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
  description: string;
  characterImageUrl?: string;
  greetingAudio?: string;
  characterVideoUrl?: string;
}

export async function generateToyVideo(profile: ToyProfile): Promise<string | undefined> {
  const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
  const ai = new GoogleGenAI({ apiKey });
  
  try {
    let operation = await ai.models.generateVideos({
      model: 'veo-3.1-fast-generate-preview',
      prompt: `A living, breathing stuffed animal doll named ${profile.name}. 
      It has a tactile plush texture, hand-stitched seams, and a charming handmade character aesthetic. 
      Personality: ${profile.personality}. 
      Description: ${profile.description}. 
      The character is waving its soft fabric paw and smiling warmly at the camera in a cozy, magical playroom. 
      Cinematic lighting that highlights the fabric fibers and textures.`,
      image: profile.characterImageUrl ? {
        imageBytes: profile.characterImageUrl.split(',')[1],
        mimeType: 'image/png',
      } : undefined,
      config: {
        numberOfVideos: 1,
        resolution: '720p',
        aspectRatio: '16:9'
      }
    });

    // Poll for completion
    while (!operation.done) {
      await new Promise(resolve => setTimeout(resolve, 10000));
      operation = await ai.operations.getVideosOperation({operation: operation});
    }

    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
    if (downloadLink) {
      const response = await fetch(downloadLink, {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey || '',
        },
      });
      const blob = await response.blob();
      return URL.createObjectURL(blob);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("Requested entity was not found")) {
      // This might indicate the API key needs to be re-selected
      console.error("API Key error, might need re-selection");
    }
    console.error("Video generation failed:", err);
  }
  return undefined;
}

export async function identifyToy(base64Image: string): Promise<ToyProfile> {
  const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      {
        parts: [
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image,
            },
          },
          {
            text: "Identify this stuffed animal and create a friendly, kid-appropriate character profile for it. Return the profile in JSON format.",
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: "A cute name for the toy" },
          personality: { type: Type.STRING, description: "A brief description of its personality (e.g., curious, brave, sleepy)" },
          voice: { 
            type: Type.STRING, 
            description: "Choose the most fitting voice from: Puck, Charon, Kore, Fenrir, Zephyr",
            enum: ["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]
          },
          description: { type: Type.STRING, description: "A short description of what the toy looks like" }
        },
        required: ["name", "personality", "voice", "description"]
      }
    }
  });

  const profile = JSON.parse(response.text || "{}") as ToyProfile;

  // Generate Character Image
  try {
    const imageResponse = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          {
            text: `A high-quality, tactile 3D stuffed animal character that looks like a real plush doll. 
            It should have visible fabric textures like felt, wool, or soft cotton, with hand-stitched details, 
            charming button eyes, and a handmade aesthetic. 
            Description: ${profile.description}. 
            Name: ${profile.name}. 
            The character should look alive and friendly, set against a cozy, soft-focus playroom background.`,
          },
        ],
      },
    });
    
    for (const part of imageResponse.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        profile.characterImageUrl = `data:image/png;base64,${part.inlineData.data}`;
        break;
      }
    }
  } catch (err) {
    console.error("Image generation failed:", err);
  }

  // Generate Greeting Audio
  try {
    const greetingResponse = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `Say cheerfully: Hi there! I'm ${profile.name}. I'm so happy to meet you! ${profile.personality === 'sleepy' ? '*yawn*' : ''} Shall we play and learn together?` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: profile.voice },
          },
        },
      },
    });

    const base64Audio = greetingResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      profile.greetingAudio = base64Audio;
    }
  } catch (err) {
    console.error("Greeting audio generation failed:", err);
  }

  return profile;
}
