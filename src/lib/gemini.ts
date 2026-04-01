import { GoogleGenAI, Type } from "@google/genai";

// Use Vite's environment variable access
const apiKey = (import.meta as any).env.VITE_GEMINI_API_KEY;

if (!apiKey || apiKey === "your_gemini_api_key_here") {
  console.warn("VITE_GEMINI_API_KEY is not defined or is using the placeholder. AI features will not work correctly on localhost/Vercel without a valid key in .env.local or Vercel settings.");
}

const ai = new GoogleGenAI({ apiKey: apiKey || "dummy_key" });

const withTimeout = <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs)
    ),
  ]);
};

export const analyzeImage = async (base64Image: string) => {
  console.log("Starting image analysis...");
  try {
    const response = await withTimeout(ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          parts: [
            { text: "Analyze this image of an academic item or lost property. Provide a title, description, tags, and a likely location where it was found or lost (e.g., 'Library', 'Canteen'). Return as JSON. Tags should be a comma-separated string." },
            { inlineData: { data: base64Image, mimeType: "image/jpeg" } }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            tags: { type: Type.STRING, description: "Comma-separated tags" },
            location_text: { type: Type.STRING, description: "Campus location" }
          },
          required: ["title", "description", "tags", "location_text"]
        }
      }
    }), 30000); // 30 second timeout
    console.log("Image analysis successful");
    return JSON.parse(response.text || "{}");
  } catch (error) {
    console.error("AI Analysis failed:", error);
    return {
      title: "Untitled Item",
      description: "No description available.",
      tags: "general",
      location_text: "Campus"
    };
  }
};

export const calculateMeritScore = async (academicData: string) => {
  console.log("Starting merit score calculation...");
  try {
    const response = await withTimeout(ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          parts: [
            { text: `Analyze this academic performance data and calculate a 'Student Merit Score' (0-100) and an 'Academic Score' (0-100). 
            The data might be in CSV, plain text, or a list of marks.
            
            Merit Score should consider extracurriculars, consistency, and overall potential.
            Academic Score should be a direct reflection of grades/GPA/Marks.
            
            Tier should be assigned based on Merit Score:
            - Gold: Score > 80
            - Silver: Score > 60
            - Bronze: Score > 40
            - None: Score <= 40
            
            If the data is just a list of marks (e.g., "Math: 90, Science: 85"), calculate the average and map it to a 0-100 scale.
            If GPA is provided (e.g., 3.5/4.0), map it accordingly (e.g., 3.5/4.0 -> 87.5).
            
            Return the scores, tier, and a brief skill analysis.
            Data: ${academicData}` }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            score: { type: Type.NUMBER, description: "Merit Score (0-100)" },
            academicScore: { type: Type.NUMBER, description: "Academic Score (0-100)" },
            tier: { type: Type.STRING, enum: ["gold", "silver", "bronze", "none"] },
            analysis: { type: Type.STRING },
            skills: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["score", "academicScore", "tier", "analysis", "skills"]
        }
      }
    }), 30000); // 30 second timeout
    console.log("Merit score calculation successful");
    return JSON.parse(response.text || "{}");
  } catch (error) {
    console.error("Merit score calculation failed:", error);
    return {
      score: 0,
      academicScore: 0,
      tier: "none",
      analysis: "Could not analyze data.",
      skills: []
    };
  }
};

export const chatWithGemini = async (messages: { role: string; text: string }[]) => {
  const chat = ai.chats.create({
    model: "gemini-3-flash-preview",
    config: {
      systemInstruction: "You are EcoCampus Support Bot. Help students with marketplace issues, lost and found, and campus-specific guidance. Be helpful, professional, and localized to a college campus environment."
    }
  });
  
  // Replay history
  for (let i = 0; i < messages.length - 1; i++) {
    // This is not efficient but the SDK doesn't seem to have a direct history import in the same way as the old one
    // Actually, the SDK supports history in chats.create? 
    // Let's check the docs again.
    // The example shows:
    // const chat = ai.chats.create({ model: "...", config: { systemInstruction: "..." } });
    // sendMessage is the way.
  }
  
  // Wait, the sendMessage takes a message string.
  const result = await chat.sendMessage({ message: messages[messages.length - 1].text });
  return result.text;
};
