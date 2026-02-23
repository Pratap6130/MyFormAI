const { GoogleGenerativeAI } = require("@google/generative-ai");

const apiKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY;
const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;

const generationConfig = {
  temperature: 1,
  topP: 0.95,
  topK: 40,
  maxOutputTokens: 2048,
  responseMimeType: "application/json", // Ensures JSON response
};

const configuredModels = (
  process.env.NEXT_PUBLIC_GEMINI_MODEL_LIST || "gemini-2.0-flash"
)
  .split(",")
  .map((modelName) => modelName.trim())
  .filter(Boolean);

const chatSessions = new Map();
let activeModelName = null;

const getChatSession = (modelName) => {
  if (!genAI) {
    const missingKeyError = new Error("Gemini API key is not configured.");
    missingKeyError.code = "GEMINI_MISSING_API_KEY";
    throw missingKeyError;
  }

  if (!chatSessions.has(modelName)) {
    const model = genAI.getGenerativeModel({ model: modelName });
    const session = model.startChat({
      generationConfig,
      history: [],
    });
    chatSessions.set(modelName, session);
  }

  return chatSessions.get(modelName);
};

const isModelNotFoundError = (error) => {
  const errorMessage = String(error?.message || "").toLowerCase();
  return (
    errorMessage.includes("not found") ||
    errorMessage.includes("404") ||
    errorMessage.includes("is not supported")
  );
};

const extractRetryAfterSeconds = (errorMessage) => {
  const retryDelayMatch = errorMessage.match(/retryDelay\":\"(\d+)s\"/i);
  if (retryDelayMatch?.[1]) {
    return Number(retryDelayMatch[1]);
  }

  const retryInMatch = errorMessage.match(/retry in\s+([\d.]+)s/i);
  if (retryInMatch?.[1]) {
    return Math.ceil(Number(retryInMatch[1]));
  }

  return undefined;
};

const isRateLimitError = (error) => {
  const errorMessage = String(error?.message || "").toLowerCase();
  return errorMessage.includes("429") || errorMessage.includes("quota exceeded");
};

export const AiChatSession = {
  sendMessage: async (prompt) => {
    const modelOrder = activeModelName
      ? [activeModelName, ...configuredModels.filter((name) => name !== activeModelName)]
      : configuredModels;

    let lastError = null;
    let rateLimitError = null;

    for (const modelName of modelOrder) {
      try {
        const session = getChatSession(modelName);
        const result = await session.sendMessage(prompt);
        activeModelName = modelName;
        return result;
      } catch (error) {
        lastError = error;
        if (isRateLimitError(error)) {
          rateLimitError = error;
          continue;
        }

        if (!isModelNotFoundError(error)) {
          throw error;
        }
      }
    }

    if (rateLimitError) {
      const enrichedError = new Error(rateLimitError?.message || "Gemini rate limit exceeded");
      enrichedError.code = "GEMINI_RATE_LIMIT";
      enrichedError.retryAfterSeconds = extractRetryAfterSeconds(String(rateLimitError?.message || ""));
      throw enrichedError;
    }

    throw (
      lastError ||
      new Error("No compatible Gemini model found. Update NEXT_PUBLIC_GEMINI_MODEL_LIST.")
    );
  },
};

 