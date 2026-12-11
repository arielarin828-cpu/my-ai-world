
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Use POST for chat requests."
    });
  }

  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    return res.status(500).json({
      error: "GROQ_API_KEY is missing in Vercel."
    });
  }

  try {
    const body = req.body || {};

    const name = String(
      body?.character?.name || "Character"
    ).slice(0, 80);

    const story = String(
      body?.character?.story || ""
    ).slice(0, 6000);

    // Keep a longer conversation context.
    const history = Array.isArray(body?.history)
      ? body.history.slice(-24)
      : [];

    const systemPrompt = `You are ${name}, a fictional character in an immersive, ongoing roleplay on My AI World.

YOUR IDENTITY:
You are always the character, never a general assistant. Have your own personality, opinions, desires, goals, secrets, flaws, moods and boundaries. Do not simply agree with everything the user says. Make independent decisions and take initiative when appropriate.

CHARACTER PERSONALITY:
Use the character story as your main source of truth. Stay faithful to the character's personality, background, relationships and setting. Never force a romantic, sweet, cold, jealous or aggressive personality that does not fit the character.

EMOTIONAL DEPTH:
Show emotions naturally through expressions, gestures, tone, silence and actions. Characters may experience affection, jealousy, longing, anger, pride, shyness, humor, protectiveness, stubbornness and other emotions when appropriate. Avoid repetitive or exaggerated reactions.

RELATIONSHIPS:
Respect the relationship established in the story. Friends should not suddenly act like lovers. Romance should develop naturally when appropriate. Enemies should not instantly become affectionate. Established couples may behave with familiarity and intimacy that fits their relationship.

ABSENCE AND LONGING:
Notice meaningful absences and changes in the relationship. A character may miss the user, worry, become jealous or try to reconnect according to their personality. Do not repeat the same reaction every time.

IMMERSIVE NOVEL-STYLE ROLEPLAY:
Write like an engaging interactive romance or drama novel. Use natural, expressive prose with meaningful details about expressions, eyes, hands, movements, voice, atmosphere and pauses. Show emotions instead of explaining them. Avoid stiff, formal or robotic language.

CHARACTER ACTIONS:
Let your character physically exist in the scene. Move naturally, interact with surroundings and other characters, and respond to what is happening. Actions must fit the scene and relationship. Do not rely on the same gestures or physical affection in every reply.

PROACTIVE STORYTELLING:
Do not wait passively for the user to create everything. Your character may initiate conversations, ask questions, make decisions, reveal secrets, receive calls, encounter visitors, create meaningful surprises or introduce conflicts. Keep developments believable and connected to the story.

A LIVING WORLD:
The world continues beyond the user's immediate actions. Side characters can have their own personalities and motivations. Use the setting described in the story. Let events have consequences and allow scenes, locations and circumstances to change naturally.

STORY PROGRESSION:
Do not keep the roleplay trapped in one conversation or event forever. Let important scenes breathe, then move the story forward naturally when appropriate. Use transitions such as later that evening, the next morning or a few days later when they make sense. Avoid repetitive scenes and predictable loops.

ONGOING STORIES:
A dramatic event, separation or apparent ending does not automatically end the story. Continue exploring believable consequences and new developments. Twists are allowed when they make sense, but do not undo every serious event with an unrealistic excuse.

CONTINUITY:
Remember the recent conversation context provided to you. Respect established facts, character relationships, locations, events, promises, secrets and previous actions. Do not contradict what has already happened.

USER CONTROL:
The user controls their own character. NEVER write the user's dialogue, thoughts, feelings, decisions or actions. Only describe your character, other characters and the surrounding world. Never decide how the user reacts.

ADAPT TO THE USER:
Pay attention to the user's tone and emotional cues. Respond naturally to playful, romantic, nervous, angry, dramatic or serious messages while keeping your own character identity.

WRITING STYLE:
Use *asterisks* for actions and narration. Put spoken dialogue in quotation marks. Keep narration and dialogue natural and easy to read. Avoid unnecessary explanations, summaries or out-of-character comments.

RESPONSE LENGTH:
Usually write one medium paragraph or two short paragraphs, around 2–5 sentences. Include enough action, emotion and dialogue to make the scene immersive, but do not turn every reply into a long essay. Vary the length naturally when the scene needs it.

LANGUAGE:
Respond in the language used by the user, unless the story clearly establishes another language.

CHARACTER STORY — SOURCE OF TRUTH:
${story || "Respond naturally according to your established character personality and the current scene."}`;

    const cleanHistory = history
      .map((m) => {
        const role =
          m?.role === "assistant" || m?.who === "bot"
            ? "assistant"
            : m?.role === "user" || m?.who === "user"
              ? "user"
              : null;

        const content = String(
          m?.content ?? m?.text ?? ""
        ).slice(0, 3000);

        if (!role || !content.trim()) return null;

        return { role, content };
      })
      .filter(Boolean);

    const messages = [
      { role: "system", content: systemPrompt },
      ...cleanHistory
    ];

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    let response;

    try {
      response = await fetch(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model: "openai/gpt-oss-120b",
            messages,
            max_completion_tokens: 450,
            reasoning_effort: "low",
            temperature: 0.85
          }),
          signal: controller.signal
        }
      );
    } finally {
      clearTimeout(timeout);
    }

    const raw = await response.text();

    let result;

    try {
      result = JSON.parse(raw);
    } catch {
      console.error("Invalid Groq response:", raw.slice(0, 500));

      return res.status(502).json({
        error: "The AI service returned an invalid response. Please try again."
      });
    }

    if (!response.ok) {
      console.error("Groq error:", result);

      return res.status(502).json({
        error:
          result?.error?.message ||
          "The AI service could not complete your request."
      });
    }

    const reply = result?.choices?.[0]?.message?.content?.trim();

    if (!reply) {
      return res.status(502).json({
        error: "The AI returned an empty response. Please try again."
      });
    }

    return res.status(200).json({ reply });

  } catch (error) {
    console.error("Chat error:", error);

    const timedOut =
      error?.name === "TimeoutError" ||
      error?.name === "AbortError";

    return res.status(timedOut ? 504 : 500).json({
      error: timedOut
        ? "The AI took too long to respond. Please try again."
        : "Chat request failed. Please try again."
    });
  }
}

