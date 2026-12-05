import { GoogleGenAI, Type } from '@google/genai';
import { CHRISTIAN_REJECTION_MESSAGE } from './pureLogic';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ChristianVideoCheckResult {
  approved: boolean;
  message: string;
  reason: string;
}

export async function verifyChristianVideoContent(input: {
  title: string;
  description: string;
  category: string;
  transcript: string;
}): Promise<ChristianVideoCheckResult> {
  const ai = getAiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Avalie se este vídeo é apropriado para uma plataforma cristã chamada ConectaFé.
Título: ${input.title}
Categoria: ${input.category}
Descrição: ${input.description}
Transcrição / Contexto: ${input.transcript || '(não informada)'}`,
    config: {
      systemInstruction: `Você é um moderador justo e cuidadoso da plataforma cristã ConectaFé.
Regras obrigatórias:
1. Avalie o conteúdo e o contexto completo, nunca apenas palavras isoladas.
2. NÃO reprove opiniões teológicas, interpretações bíblicas diferentes, debates respeitosos entre denominações ou testemunhos sinceros (incluindo menções a lutas superadas como testemunho de fé).
3. Reprove SOMENTE conteúdo que seja claramente contrário à proposta cristã: conteúdo sexual explícito, violência gratuita, discurso de ódio, blasfêmia mal-intencionada, ocultismo/anti-cristianismo explícito, golpes ou conteúdo totalmente alheio e inadequado.
4. Responda em JSON estruturado com approved (boolean) e reason (string em português explicando brevemente).`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          approved: { type: Type.BOOLEAN },
          reason: { type: Type.STRING },
        },
        required: ['approved', 'reason'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    approved?: boolean;
    reason?: string;
  };
  const approved = Boolean(parsed.approved);
  return {
    approved,
    message: approved ? 'Conteúdo aprovado para o ConectaFé.' : CHRISTIAN_REJECTION_MESSAGE,
    reason: parsed.reason || (approved ? 'Compatível com a proposta cristã.' : 'Conteúdo inadequado.'),
  };
}

export interface VideoAiSuggestions {
  suggestedTitle: string;
  suggestedDescription: string;
  suggestedCategory: string;
  chapters: { timestampSec: number; title: string }[];
}

export async function analyzeVideoForChaptersAndMeta(input: {
  title: string;
  description: string;
  transcript: string;
}): Promise<VideoAiSuggestions> {
  const ai = getAiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Analise os dados do vídeo cristão abaixo e sugira título otimizado, descrição clara, categoria e capítulos com marcações de tempo em segundos.
Título atual: ${input.title}
Descrição atual: ${input.description}
Transcrição / Roteiro: ${input.transcript}`,
    config: {
      systemInstruction:
        'Você auxilia criadores cristãos a organizarem vídeos no estilo YouTube. Retorne JSON válido em português brasileiro. Categorias possíveis: Ensino Bíblico, Pregação, Louvor e Adoração, Testemunho, Devocional, Estudo em Grupo, Família Cristã.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestedTitle: { type: Type.STRING },
          suggestedDescription: { type: Type.STRING },
          suggestedCategory: { type: Type.STRING },
          chapters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                timestampSec: { type: Type.INTEGER },
                title: { type: Type.STRING },
              },
              required: ['timestampSec', 'title'],
            },
          },
        },
        required: ['suggestedTitle', 'suggestedDescription', 'suggestedCategory', 'chapters'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<VideoAiSuggestions>;
  return {
    suggestedTitle: parsed.suggestedTitle || input.title,
    suggestedDescription: parsed.suggestedDescription || input.description,
    suggestedCategory: parsed.suggestedCategory || 'Ensino Bíblico',
    chapters: Array.isArray(parsed.chapters) ? parsed.chapters : [],
  };
}

export interface DevotionalAssistResult {
  title: string;
  content: string;
  verseRef: string;
  songs: {
    title: string;
    artist: string;
    youtubeUrl: string;
    letrasUrl: string;
  }[];
}

export async function assistDevotional(input: {
  mode: 'generate' | 'improve';
  topicOrDraft: string;
  currentTitle?: string;
}): Promise<DevotionalAssistResult> {
  const ai = getAiClient();

  const prompt =
    input.mode === 'generate'
      ? `Crie um devocional cristão completo, bem estruturado em parágrafos, profundo e acolhedor sobre o tema: "${input.topicOrDraft}".`
      : `Melhore, corrija erros de gramática, organize em parágrafos claros e enriqueça este devocional mantendo a voz do autor:\nTítulo: ${input.currentTitle || ''}\nTexto: ${input.topicOrDraft}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: `Você é um assistente editorial cristão do aplicativo ConectaFé.
Retorne JSON em português brasileiro contendo:
- title: sugestão de título inspirador
- content: texto organizado em parágrafos separados por \\n\\n, sem markdown excessivo
- verseRef: referência bíblica principal exata (ex: "Salmos 23:1-3")
- songs: 2 a 3 músicas de louvor cristãs brasileiras ou internacionais muito conhecidas que combinem com o tema, com title e artist exatos e reais.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          content: { type: Type.STRING },
          verseRef: { type: Type.STRING },
          songs: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                artist: { type: Type.STRING },
              },
              required: ['title', 'artist'],
            },
          },
        },
        required: ['title', 'content', 'verseRef', 'songs'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    title?: string;
    content?: string;
    verseRef?: string;
    songs?: { title: string; artist: string }[];
  };

  const songs = (parsed.songs ?? []).slice(0, 3).map((s) => {
    const query = encodeURIComponent(`${s.title} ${s.artist}`.trim());
    return {
      title: s.title,
      artist: s.artist,
      youtubeUrl: `https://www.youtube.com/results?search_query=${query}`,
      letrasUrl: `https://www.letras.mus.br/?q=${query}`,
    };
  });

  return {
    title: parsed.title || input.currentTitle || 'Devocional Diário',
    content: parsed.content || input.topicOrDraft,
    verseRef: parsed.verseRef || '',
    songs,
  };
}

export async function transcribeMediaBuffer(
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  const ai = getAiClient();
  const base64 = buffer.toString('base64');
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: mimeType || 'audio/webm',
            data: base64,
          },
        },
        {
          text: 'Transcreva fielmente em português o áudio desta reunião/chamada cristã, incluindo marcações aproximadas de tempo como [00:15] quando houver troca de assunto.',
        },
      ],
    },
  });
  return (response.text ?? '').trim();
}

export interface RecordingSummaryResult {
  mainTopics: string[];
  teachings: string[];
  bibleVerses: string[];
  conclusions: string[];
  keyMoments: { timestampSec: number; label: string; summary: string }[];
}

export async function summarizeRecordingTranscript(
  transcript: string,
  title: string
): Promise<RecordingSummaryResult> {
  const ai = getAiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Título da gravação: ${title}\n\nTranscrição:\n${transcript}`,
    config: {
      systemInstruction: `Você resume gravações de chamadas cristãs no ConectaFé.
REGRA INEGOCIÁVEL: Baseie-se EXCLUSIVAMENTE na transcrição fornecida.
NUNCA invente versículos bíblicos, ensinamentos ou conclusões que não estejam presentes na transcrição.
Se nenhum versículo bíblico for mencionado com segurança na transcrição, retorne bibleVerses como [].
Identifique assuntos principais, ensinamentos compartilhados, versículos citados, conclusões e momentos importantes com timestampSec (inteiro em segundos).`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          mainTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
          teachings: { type: Type.ARRAY, items: { type: Type.STRING } },
          bibleVerses: { type: Type.ARRAY, items: { type: Type.STRING } },
          conclusions: { type: Type.ARRAY, items: { type: Type.STRING } },
          keyMoments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                timestampSec: { type: Type.INTEGER },
                label: { type: Type.STRING },
                summary: { type: Type.STRING },
              },
              required: ['timestampSec', 'label', 'summary'],
            },
          },
        },
        required: ['mainTopics', 'teachings', 'bibleVerses', 'conclusions', 'keyMoments'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<RecordingSummaryResult>;
  return {
    mainTopics: parsed.mainTopics ?? [],
    teachings: parsed.teachings ?? [],
    bibleVerses: parsed.bibleVerses ?? [],
    conclusions: parsed.conclusions ?? [],
    keyMoments: parsed.keyMoments ?? [],
  };
}

export async function assistBibleAndEbook(input: {
  task: 'bible_study' | 'ebook_chapter';
  prompt: string;
  reference?: string;
}): Promise<{ title: string; content: string; verseRef: string }> {
  const ai = getAiClient();

  const systemInstruction =
    input.task === 'bible_study'
      ? 'Você é um professor de estudo bíblico claro, reverente e fiel ao texto bíblico. Explique contexto histórico, aplicação prática e referências cruzadas em português.'
      : 'Você é um coautor editorial cristão ajudando a redigir um capítulo de e-book cristão profundo, bem estruturado e edificante em português.';

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `${input.reference ? `Referência: ${input.reference}\n` : ''}${input.prompt}`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          content: { type: Type.STRING },
          verseRef: { type: Type.STRING },
        },
        required: ['title', 'content', 'verseRef'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    title?: string;
    content?: string;
    verseRef?: string;
  };
  return {
    title: parsed.title || 'Estudo Bíblico',
    content: parsed.content || '',
    verseRef: parsed.verseRef || input.reference || '',
  };
}

export interface EbookStudioAiResult {
  suggestedTitle: string;
  suggestedSubtitle: string;
  suggestedDescription: string;
  chapters: { title: string; verseRef: string; content: string }[];
  notes: string;
}

export async function assistEbookStudio(input: {
  action:
    | 'generate_book'
    | 'suggest_chapters'
    | 'organize_and_review'
    | 'suggest_meta';
  themeOrTopic: string;
  currentTitle?: string;
  currentSubtitle?: string;
  currentDescription?: string;
  currentChapters?: { title: string; verseRef: string; content: string }[];
}): Promise<EbookStudioAiResult> {
  const ai = getAiClient();

  const serializedChapters = JSON.stringify(input.currentChapters ?? [], null, 2);

  let taskPrompt = '';
  if (input.action === 'generate_book') {
    taskPrompt = `Crie um e-book cristão completo, estruturado em 3 a 5 capítulos profundos e bem redigidos sobre o tema: "${input.themeOrTopic}". Sugira também título, subtítulo, descrição atraente e referências bíblicas fiéis.`;
  } else if (input.action === 'suggest_chapters') {
    taskPrompt = `Sugira uma estrutura de 4 a 6 capítulos detalhados (com título, versículo base e texto inicial estruturado) para o e-book cristão "${input.currentTitle || input.themeOrTopic}". Tema/descrição: ${input.themeOrTopic}`;
  } else if (input.action === 'suggest_meta') {
    taskPrompt = `Sugira melhorias de título, subtítulo e descrição editorial para este e-book cristão:\nTítulo atual: ${input.currentTitle || ''}\nSubtítulo atual: ${input.currentSubtitle || ''}\nDescrição atual: ${input.currentDescription || ''}\nTema/Conteúdo: ${input.themeOrTopic}\nCapítulos:\n${serializedChapters}`;
  } else {
    taskPrompt = `Revise ortografia e gramática, corrija erros, melhore a clareza e organize melhor os capítulos abaixo preservando a mensagem e a voz do autor:\nTítulo: ${input.currentTitle || ''}\nSubtítulo: ${input.currentSubtitle || ''}\nDescrição: ${input.currentDescription || ''}\nCapítulos atuais:\n${serializedChapters}`;
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: taskPrompt,
    config: {
      systemInstruction: `Você é um editor-chefe cristão da plataforma ConectaFé.
Responda em JSON válido em português brasileiro com:
- suggestedTitle: título claro e edificante
- suggestedSubtitle: subtítulo complementar
- suggestedDescription: resumo envolvente para leitores
- chapters: array de objetos { title, verseRef, content } bem estruturados em parágrafos (\\n\\n)
- notes: breve resumo do que foi criado, organizado ou revisado`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestedTitle: { type: Type.STRING },
          suggestedSubtitle: { type: Type.STRING },
          suggestedDescription: { type: Type.STRING },
          chapters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                verseRef: { type: Type.STRING },
                content: { type: Type.STRING },
              },
              required: ['title', 'verseRef', 'content'],
            },
          },
          notes: { type: Type.STRING },
        },
        required: ['suggestedTitle', 'suggestedSubtitle', 'suggestedDescription', 'chapters', 'notes'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<EbookStudioAiResult>;
  return {
    suggestedTitle: parsed.suggestedTitle || input.currentTitle || 'E-book Cristão',
    suggestedSubtitle: parsed.suggestedSubtitle || input.currentSubtitle || '',
    suggestedDescription: parsed.suggestedDescription || input.currentDescription || '',
    chapters: Array.isArray(parsed.chapters) ? parsed.chapters : input.currentChapters ?? [],
    notes: parsed.notes || 'Conteúdo gerado/revisado com sucesso.',
  };
}
