const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

const MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
] as const;

/**
 * Calls the Gemini chat completions endpoint, falling back through
 * gemini-3.5-flash-lite -> gemini-3.1-flash-lite -> gemini-3.8-flash
 * until one returns a successful response.
 */
export async function geminiChatCompletion(
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Response> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return new Response(JSON.stringify({ error: "Gemini API key is not configured." }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  let lastError = "All Gemini models failed.";
  let lastStatus = 500;

  for (const model of MODELS) {
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ ...payload, model }),
        signal,
      });
      if (res.ok) return res;
      lastStatus = res.status;
      lastError = await res.text();
    } catch (err) {
      lastStatus = 503;
      lastError = err instanceof Error ? err.message : "Request failed.";
    }
  }

  return new Response(lastError, {
    status: lastStatus,
    headers: { "Content-Type": "application/json" },
  });
}
