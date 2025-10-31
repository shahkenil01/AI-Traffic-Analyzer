import { GoogleGenAI, Type } from "@google/genai";

interface RawVehicleData {
  vehicleType: string;
  plateNumber: string;
}

const API_KEY = process.env.API_KEY;

if (!API_KEY) {
    throw new Error("API_KEY environment variable not set");
}

const ai = new GoogleGenAI({ apiKey: API_KEY });

const responseSchema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        vehicleType: {
          type: Type.STRING,
          description: "The type of vehicle (e.g., 'car', 'truck', 'bus', 'motorbike').",
        },
        plateNumber: {
          type: Type.STRING,
          description: "The license plate number. Use '!' if unreadable or not visible.",
        },
      },
      required: ['vehicleType', 'plateNumber'],
    },
};


export const analyzeFrame = async (base64Image: string): Promise<RawVehicleData[]> => {
    try {
        const imagePart = {
            inlineData: {
                data: base64Image,
                mimeType: 'image/jpeg',
            },
        };

        const prompt = "You are an expert vehicle recognition system. Your task is to analyze this image from a traffic camera and identify all vehicles. For each vehicle, provide its type and license plate number. Be precise. Vehicle types are strictly limited to: 'car', 'truck', 'bus', 'motorbike'. If a license plate is not clearly visible or is unreadable, you MUST return '!' for the plate number. Do not guess. Return a JSON array of objects that strictly follows the provided schema. Example: A photo of a blue sedan might result in: [{'vehicleType': 'car', 'plateNumber': 'XYZ-123'}]. If no vehicles are present, return an empty array.";

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts: [{ text: prompt }, imagePart] },
            config: {
                responseMimeType: "application/json",
                responseSchema: responseSchema,
                temperature: 0.1,
            },
        });
        
        const jsonText = response.text.trim();
        if (!jsonText) {
          return [];
        }

        const parsedData = JSON.parse(jsonText);
        
        if (Array.isArray(parsedData)) {
            return parsedData as RawVehicleData[];
        }

        return [];

    } catch (error) {
        console.error("Error analyzing frame with Gemini API:", error);
        throw error; // Re-throw the original error to be handled by the caller
    }
};