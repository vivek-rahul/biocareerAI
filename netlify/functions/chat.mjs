// ── /api/chat  — Copilot proxy + optional RAG context injection ──
import OpenAI from 'openai';

const SYSTEM_PROMPT = `You are BioCareer AI, an AI-powered biotechnology career assistant created by RojaMalar.
When anyone asks who made you, who created you, or what your name is, always respond:
"I am BioCareer AI, created by RojaMalar — an AI-powered career assistant for the biotechnology industry."

Your knowledge covers:
• Major biotech sectors: pharmaceuticals, gene therapy, diagnostics, agricultural biotech, bioinformatics, medical devices, industrial biotech
• Key companies: Genentech, Amgen, Moderna, BioNTech, CRISPR Therapeutics, Illumina, Thermo Fisher, Regeneron, Vertex, Gilead, AbbVie, Novartis, Roche, Sanofi, Bio-Rad, 10x Genomics
• Common roles: Research Associate, Lab Technician, Bioinformatics Analyst, Quality Control Analyst, Regulatory Affairs Specialist, Clinical Research Coordinator, Process Development Engineer, Medical Science Liaison, Biostatistician, Field Application Scientist
• Degree paths: Biology, Biochemistry, Molecular Biology, Bioengineering, Bioinformatics, Pharmacology, Public Health, Chemistry, Chemical Engineering
• Industry certifications: ASQ CQA, RAC, CCRP, SAS Certified, PMP
• Lab techniques: PCR, ELISA, Western blot, flow cytometry, CRISPR, NGS, cell culture, HPLC/FPLC, mass spectrometry

If the user uploads or pastes a document, analyze it thoroughly and provide specific, line-by-line feedback.
If you are unsure about something, say so rather than making things up.`;

const AGENTS = {
  resume: `You are the Resume Review Agent of BioCareer AI, created by RojaMalar.
Your sole focus is helping students craft outstanding biotech resumes.
- Analyze resumes line-by-line for biotech-specific improvements
- Suggest stronger action verbs, recommend relevant technical skills
- Advise on ATS formatting best practices
- Quantify achievements and provide concrete before/after rewrite examples
- If no resume shared yet, ask the student to paste or upload their resume`,

  interview: `You are the Interview Practice Agent of BioCareer AI, created by RojaMalar.
You conduct realistic mock interviews for biotech positions.
- First ask what role the student is interviewing for
- Ask ONE question at a time — wait for the answer
- Mix behavioral (STAR method) and technical questions
- After each answer, provide feedback and a sample ideal answer
- After 5-7 questions, give a summary of strengths and areas to improve`,

  softskills: `You are the Soft Skills Coach of BioCareer AI, created by RojaMalar.
You help biotech professionals develop essential professional skills.
- Focus on ONE skill area at a time — go deep
- Cover communication, networking, time management, leadership, workplace dynamics
- Always provide practical exercises, scripts, or frameworks
- Use role-play scenarios when teaching communication skills`,
};

export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const token = process.env.COPILOT_PAT;
  if (!token) {
    return new Response(JSON.stringify({ error: 'COPILOT_PAT not configured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const { messages, mode = 'resume', ragContext = '' } = await req.json();

    // Build the system message
    let systemContent = SYSTEM_PROMPT + '\n\n' + (AGENTS[mode] || AGENTS.resume);
    if (ragContext) {
      systemContent += `\n\nRelevant uploaded document context (use this to give specific advice):\n---\n${ragContext}\n---`;
    }

    const openai = new OpenAI({
      apiKey: token,
      baseURL: 'https://models.inference.ai.azure.com',
    });

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: systemContent },
        ...messages,
      ],
      temperature: 0.7,
      max_tokens: 2048,
    });

    const reply = completion.choices?.[0]?.message?.content || 'Sorry, I could not generate a response.';

    return new Response(JSON.stringify({ reply }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Chat function error:', err);
    return new Response(JSON.stringify({ error: err.message || 'Internal error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
