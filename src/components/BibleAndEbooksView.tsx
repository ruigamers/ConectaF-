import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  BookMarked,
  BookOpen,
  Download,
  Edit3,
  Eye,
  FileText,
  FileUp,
  Heading1,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  Lock,
  Plus,
  Quote,
  Sparkles,
  Table as TableIcon,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { apiFetch, getAuthToken, uploadImageFile } from '../services/api';
import type {
  BibleNote,
  EbookChapter,
  EbookItem,
  EbookPage,
  EbookPageBlock,
  User,
} from '../types';
import { SafeImage } from './SafeImage';

interface BibleAndEbooksViewProps {
  currentUser: User;
  onOpenUserProfile: (userId: string) => void;
}

const BIBLE_PASSAGES: {
  id: string;
  book: string;
  chapter: number;
  title: string;
  verses: { num: number; text: string }[];
}[] = [
  {
    id: 'salmos-23',
    book: 'Salmos',
    chapter: 23,
    title: 'Salmos 23 — O Bom Pastor',
    verses: [
      { num: 1, text: 'O Senhor é o meu pastor; nada me faltará.' },
      { num: 2, text: 'Deitar-me faz em verdes pastos, guia-me mansamente a águas tranquilas.' },
      {
        num: 3,
        text: 'Refrigera a minha alma; guia-me pelas veredas da justiça, por amor do seu nome.',
      },
      {
        num: 4,
        text: 'Ainda que eu andasse pelo vale da sombra da morte, não temeria mal algum, porque tu estás comigo; a tua vara e o teu cajado me consolam.',
      },
      {
        num: 5,
        text: 'Preparas uma mesa perante mim na presença dos meus inimigos, unges a minha cabeça com óleo, o meu cálice transborda.',
      },
      {
        num: 6,
        text: 'Certamente que a bondade e a misericórdia me seguirão todos os dias da minha vida; e habitarei na casa do Senhor por longos dias.',
      },
    ],
  },
  {
    id: 'romanos-8',
    book: 'Romanos',
    chapter: 8,
    title: 'Romanos 8 — A Vida no Espírito',
    verses: [
      {
        num: 1,
        text: 'Portanto, agora nenhuma condenação há para os que estão em Cristo Jesus, que não andam segundo a carne, mas segundo o Espírito.',
      },
      {
        num: 28,
        text: 'E sabemos que todas as coisas contribuem juntamente para o bem daqueles que amam a Deus, daqueles que são chamados segundo o seu propósito.',
      },
      { num: 31, text: 'Que diremos, pois, a estas coisas? Se Deus é por nós, quem será contra nós?' },
      {
        num: 37,
        text: 'Mas em todas estas coisas somos mais do que vencedores, por aquele que nos amou.',
      },
      {
        num: 38,
        text: 'Porque estou certo de que, nem a morte, nem a vida, nem os anjos, nem os principados, nem as potestades, nem o presente, nem o porvir,',
      },
      {
        num: 39,
        text: 'Nem a altura, nem a profundidade, nem alguma outra criatura nos poderá separar do amor de Deus, que está em Cristo Jesus nosso Senhor.',
      },
    ],
  },
  {
    id: 'filipenses-4',
    book: 'Filipenses',
    chapter: 4,
    title: 'Filipenses 4 — A Paz que Excede Todo Entendimento',
    verses: [
      { num: 4, text: 'Regozijai-vos sempre no Senhor; outra vez digo, regozijai-vos.' },
      {
        num: 6,
        text: 'Não estejais inquietos por coisa alguma; antes as vossas petições sejam em tudo conhecidas diante de Deus pela oração e súplica, com ação de graças.',
      },
      {
        num: 7,
        text: 'E a paz de Deus, que excede todo o entendimento, guardará os vossos corações e os vossos sentimentos em Cristo Jesus.',
      },
      {
        num: 8,
        text: 'Quanto ao mais, irmãos, tudo o que é verdadeiro, tudo o que é honesto, tudo o que é justo, tudo o que é puro, tudo o que é amável, tudo o que é de boa fama, se há alguma virtude, e se há algum louvor, nisso pensai.',
      },
      { num: 13, text: 'Posso todas as coisas em Cristo que me fortalece.' },
    ],
  },
  {
    id: 'joao-3',
    book: 'João',
    chapter: 3,
    title: 'João 3 — O Amor de Deus ao Mundo',
    verses: [
      {
        num: 16,
        text: 'Porque Deus amou o mundo de tal maneira que deu o seu Filho unigênito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna.',
      },
      {
        num: 17,
        text: 'Porque Deus enviou o seu Filho ao mundo, não para que condenasse o mundo, mas para que o mundo fosse salvo por ele.',
      },
    ],
  },
];

const EBOOK_CATEGORIES = [
  'Devocional',
  'Estudo Bíblico',
  'Vida Cristã',
  'Liderança & Ministério',
  'Família & Casamento',
  'Testemunho',
  'Teologia Prática',
];

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function chaptersToPages(chapters: EbookChapter[]): EbookPage[] {
  if (!chapters || chapters.length === 0) {
    return [
      {
        id: makeId('pg'),
        title: 'Página 1',
        blocks: [{ id: makeId('blk'), kind: 'heading', text: 'Introdução', bold: true }],
      },
    ];
  }
  return chapters.map((ch, idx) => {
    const blocks: EbookPageBlock[] = [
      { id: makeId('blk'), kind: 'heading', text: ch.title || `Capítulo ${idx + 1}`, bold: true },
    ];
    if (ch.verseRef) {
      blocks.push({ id: makeId('blk'), kind: 'quote', text: ch.verseRef, italic: true });
    }
    const paragraphs = (ch.content || '')
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (paragraphs.length === 0) {
      blocks.push({ id: makeId('blk'), kind: 'paragraph', text: '' });
    } else {
      for (const p of paragraphs) {
        blocks.push({ id: makeId('blk'), kind: 'paragraph', text: p });
      }
    }
    return {
      id: makeId('pg'),
      title: ch.title || `Capítulo ${idx + 1}`,
      blocks,
    };
  });
}

function pagesToChapters(pages: EbookPage[]): EbookChapter[] {
  return pages.map((pg, idx) => {
    const heading = pg.blocks.find((b) => b.kind === 'heading')?.text || pg.title || `Capítulo ${idx + 1}`;
    const verseRef = pg.blocks.find((b) => b.kind === 'quote')?.text || '';
    const textParts = pg.blocks
      .filter((b) => b.kind !== 'heading' && b.kind !== 'quote')
      .map((b) => {
        if (b.kind === 'table' && b.rows) {
          return b.rows.map((r) => r.join(' | ')).join('\n');
        }
        if (b.kind === 'link') {
          return `${b.text || 'Link'}: ${b.url || ''}`;
        }
        return b.text || b.caption || '';
      })
      .filter(Boolean);
    return {
      title: heading,
      verseRef,
      content: textParts.join('\n\n'),
    };
  });
}

function exportEbookToPdf(spec: {
  title: string;
  subtitle: string;
  authorName: string;
  category: string;
  description: string;
  headerText: string;
  footerText: string;
  pages: EbookPage[];
}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 52;
  const contentW = pageW - marginX * 2;

  // Cover Page
  doc.setFillColor(9, 14, 28);
  doc.rect(0, 0, pageW, pageH, 'F');
  doc.setTextColor(251, 191, 36);
  doc.setFontSize(11);
  doc.text((spec.category || 'E-book Cristão').toUpperCase(), marginX, 110);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  const titleLines = doc.splitTextToSize(spec.title || 'E-book ConectaFé', contentW);
  doc.text(titleLines, marginX, 155);

  let y = 155 + titleLines.length * 32 + 12;
  if (spec.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(14);
    doc.setTextColor(203, 213, 225);
    const subLines = doc.splitTextToSize(spec.subtitle, contentW);
    doc.text(subLines, marginX, y);
    y += subLines.length * 20 + 20;
  }

  doc.setFontSize(12);
  doc.setTextColor(96, 165, 250);
  doc.text(`Por ${spec.authorName || 'Autor ConectaFé'}`, marginX, y + 10);

  if (spec.description) {
    doc.setFontSize(11);
    doc.setTextColor(148, 163, 184);
    const descLines = doc.splitTextToSize(spec.description, contentW);
    doc.text(descLines, marginX, y + 54);
  }

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Produzido no Estúdio ConectaFé', marginX, pageH - 42);

  // Content Pages
  const totalPages = spec.pages.length;
  spec.pages.forEach((pg, pgIdx) => {
    doc.addPage();
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageW, pageH, 'F');

    const drawHeaderFooter = () => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      if (spec.headerText) {
        doc.text(spec.headerText, marginX, 34);
      }
      doc.text(pg.title || `Página ${pgIdx + 1}`, pageW - marginX, 34, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, 44, pageW - marginX, 44);

      doc.line(marginX, pageH - 46, pageW - marginX, pageH - 46);
      if (spec.footerText) {
        doc.text(spec.footerText, marginX, pageH - 30);
      }
      doc.text(`Página ${pgIdx + 1} de ${totalPages}`, pageW - marginX, pageH - 30, {
        align: 'right',
      });
    };

    drawHeaderFooter();
    let cursorY = 74;

    const ensureSpace = (needed: number) => {
      if (cursorY + needed > pageH - 64) {
        doc.addPage();
        doc.setFillColor(255, 255, 255);
        doc.rect(0, 0, pageW, pageH, 'F');
        drawHeaderFooter();
        cursorY = 74;
      }
    };

    for (const blk of pg.blocks) {
      if (blk.kind === 'heading') {
        doc.setFont('helvetica', blk.italic ? 'bolditalic' : 'bold');
        doc.setFontSize(18);
        doc.setTextColor(15, 23, 42);
        const lines = doc.splitTextToSize(blk.text || '', contentW);
        ensureSpace(lines.length * 24 + 10);
        doc.text(lines, marginX, cursorY);
        cursorY += lines.length * 24 + 10;
      } else if (blk.kind === 'subtitle') {
        doc.setFont('helvetica', blk.italic ? 'bolditalic' : 'bold');
        doc.setFontSize(13);
        doc.setTextColor(37, 99, 235);
        const lines = doc.splitTextToSize(blk.text || '', contentW);
        ensureSpace(lines.length * 18 + 8);
        doc.text(lines, marginX, cursorY);
        cursorY += lines.length * 18 + 8;
      } else if (blk.kind === 'quote') {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(11);
        doc.setTextColor(180, 83, 9);
        const lines = doc.splitTextToSize(`"${blk.text || ''}"`, contentW - 20);
        ensureSpace(lines.length * 16 + 10);
        doc.text(lines, marginX + 12, cursorY);
        cursorY += lines.length * 16 + 10;
      } else if (blk.kind === 'link') {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10.5);
        doc.setTextColor(29, 78, 216);
        const label = `${blk.text || blk.url || 'Link'}${blk.url ? ` (${blk.url})` : ''}`;
        const lines = doc.splitTextToSize(label, contentW);
        ensureSpace(lines.length * 15 + 8);
        doc.text(lines, marginX, cursorY);
        cursorY += lines.length * 15 + 8;
      } else if (blk.kind === 'table' && blk.rows?.length) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(30, 41, 59);
        for (const row of blk.rows) {
          const line = row.join('  |  ');
          const lines = doc.splitTextToSize(line, contentW);
          ensureSpace(lines.length * 14 + 4);
          doc.text(lines, marginX, cursorY);
          cursorY += lines.length * 14 + 4;
        }
        cursorY += 8;
      } else if (blk.kind === 'image') {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9.5);
        doc.setTextColor(100, 116, 139);
        const cap = blk.caption ? `[Imagem: ${blk.caption}]` : '[Imagem inserida no e-book]';
        ensureSpace(20);
        doc.text(cap, marginX, cursorY);
        cursorY += 18;
      } else {
        const style =
          blk.bold && blk.italic
            ? 'bolditalic'
            : blk.bold
              ? 'bold'
              : blk.italic
                ? 'italic'
                : 'normal';
        doc.setFont('helvetica', style);
        doc.setFontSize(11);
        doc.setTextColor(30, 41, 59);
        const lines = doc.splitTextToSize(blk.text || '', contentW);
        ensureSpace(lines.length * 16 + 8);
        doc.text(lines, marginX, cursorY);
        cursorY += lines.length * 16 + 10;
      }
    }
  });

  const safeFile = (spec.title || 'ebook-conectafe')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  doc.save(`${safeFile || 'ebook-conectafe'}.pdf`);
}

export function BibleAndEbooksView({
  currentUser,
  onOpenUserProfile,
}: BibleAndEbooksViewProps) {
  const [section, setSection] = useState<'bible' | 'ebooks'>('bible');
  const [selectedPassageId, setSelectedPassageId] = useState(BIBLE_PASSAGES[0].id);
  const [notes, setNotes] = useState<BibleNote[]>([]);
  const [selectedVerse, setSelectedVerse] = useState<number>(1);
  const [noteInput, setNoteInput] = useState('');
  const [studyInsight, setStudyInsight] = useState<{ title: string; content: string } | null>(null);
  const [aiStudyLoading, setAiStudyLoading] = useState(false);

  // E-books Library & Reader
  const [ebooks, setEbooks] = useState<EbookItem[]>([]);
  const [readingBook, setReadingBook] = useState<EbookItem | null>(null);

  // Full E-book Studio State
  const [showStudio, setShowStudio] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [creationMode, setCreationMode] = useState<'scratch' | 'pdf' | 'ai'>('scratch');
  const [studioTab, setStudioTab] = useState<'editor' | 'preview'>('editor');

  const [ebTitle, setEbTitle] = useState('');
  const [ebSubtitle, setEbSubtitle] = useState('');
  const [ebAuthorName, setEbAuthorName] = useState(currentUser.displayName);
  const [ebDesc, setEbDesc] = useState('');
  const [ebCategory, setEbCategory] = useState(EBOOK_CATEGORIES[0]);
  const [ebCover, setEbCover] = useState('/src/assets/images/ebook_faith_cover_1796497607029.jpg');
  const [ebLogoUrl, setEbLogoUrl] = useState('');
  const [ebHeaderText, setEbHeaderText] = useState('ConectaFé Edições');
  const [ebFooterText, setEbFooterText] = useState('Para edificação do Corpo de Cristo');
  const [ebVisibility, setEbVisibility] = useState<'public' | 'private' | 'draft'>('public');
  const [ebPages, setEbPages] = useState<EbookPage[]>([
    {
      id: makeId('pg'),
      title: 'Capítulo 1',
      blocks: [
        { id: makeId('blk'), kind: 'heading', text: 'Capítulo 1 — Introdução', bold: true },
        { id: makeId('blk'), kind: 'paragraph', text: '' },
      ],
    },
  ]);
  const [activePageIndex, setActivePageIndex] = useState(0);

  // PDF Import & AI Studio Helpers
  const [sourcePdfFileName, setSourcePdfFileName] = useState('');
  const [sourcePdfUrl, setSourcePdfUrl] = useState('');
  const [pdfNotice, setPdfNotice] = useState('');
  const [pdfUploading, setPdfUploading] = useState(false);

  const [aiThemeInput, setAiThemeInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [studioError, setStudioError] = useState('');
  const [studioStatus, setStudioStatus] = useState('');
  const [savingBook, setSavingBook] = useState(false);

  const passage = BIBLE_PASSAGES.find((p) => p.id === selectedPassageId) || BIBLE_PASSAGES[0];

  const loadData = async () => {
    const [nRes, eRes] = await Promise.all([
      apiFetch<{ notes: BibleNote[] }>('/api/bible/notes'),
      apiFetch<{ ebooks: EbookItem[] }>('/api/ebooks'),
    ]);
    setNotes(nRes.notes);
    setEbooks(eRes.ebooks);
  };

  useEffect(() => {
    loadData();
  }, []);

  const resetStudio = () => {
    setEditingBookId(null);
    setCreationMode('scratch');
    setStudioTab('editor');
    setEbTitle('');
    setEbSubtitle('');
    setEbAuthorName(currentUser.displayName);
    setEbDesc('');
    setEbCategory(EBOOK_CATEGORIES[0]);
    setEbCover('/src/assets/images/ebook_faith_cover_1796497607029.jpg');
    setEbLogoUrl('');
    setEbHeaderText('ConectaFé Edições');
    setEbFooterText('Para edificação do Corpo de Cristo');
    setEbVisibility('public');
    setEbPages([
      {
        id: makeId('pg'),
        title: 'Capítulo 1',
        blocks: [
          { id: makeId('blk'), kind: 'heading', text: 'Capítulo 1 — Introdução', bold: true },
          { id: makeId('blk'), kind: 'paragraph', text: '' },
        ],
      },
    ]);
    setActivePageIndex(0);
    setSourcePdfFileName('');
    setSourcePdfUrl('');
    setPdfNotice('');
    setAiThemeInput('');
    setStudioError('');
    setStudioStatus('');
  };

  const openStudioForNew = (mode: 'scratch' | 'pdf' | 'ai') => {
    resetStudio();
    setCreationMode(mode);
    setShowStudio(true);
  };

  const openStudioForEdit = (eb: EbookItem) => {
    resetStudio();
    setEditingBookId(eb.id);
    setEbTitle(eb.title);
    setEbSubtitle(eb.subtitle || '');
    setEbAuthorName(eb.authorName || eb.authorDisplayName);
    setEbDesc(eb.description || '');
    setEbCategory(eb.category || EBOOK_CATEGORIES[0]);
    setEbCover(eb.coverUrl || '/src/assets/images/ebook_faith_cover_1796497607029.jpg');
    setEbLogoUrl(eb.logoUrl || '');
    setEbHeaderText(eb.headerText || '');
    setEbFooterText(eb.footerText || '');
    setEbVisibility(eb.visibility);
    setSourcePdfFileName(eb.sourcePdfFileName || '');
    setSourcePdfUrl(eb.sourcePdfUrl || '');
    setEbPages(eb.pages?.length ? eb.pages : chaptersToPages(eb.chapters));
    setShowStudio(true);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    await apiFetch('/api/bible/notes', {
      method: 'POST',
      body: JSON.stringify({
        book: passage.book,
        chapter: passage.chapter,
        verse: selectedVerse,
        note: noteInput,
      }),
    });
    setNoteInput('');
    await loadData();
  };

  const handleDeleteNote = async (id: string) => {
    await apiFetch(`/api/bible/notes/${id}`, { method: 'DELETE' });
    await loadData();
  };

  const handleAiBibleStudy = async () => {
    setAiStudyLoading(true);
    try {
      const res = await apiFetch<{ title: string; content: string }>('/api/ai/bible-ebook', {
        method: 'POST',
        body: JSON.stringify({
          task: 'bible_study',
          reference: `${passage.book} ${passage.chapter}:${selectedVerse}`,
          prompt: `Explique o contexto bíblico e aplicação prática de ${passage.book} ${passage.chapter}:${selectedVerse}.`,
        }),
      });
      setStudyInsight(res);
    } finally {
      setAiStudyLoading(false);
    }
  };

  const handleImportPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStudioError('');
    setPdfNotice('');
    setPdfUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file, file.name);
      const token = getAuthToken();
      const resp = await fetch('/api/ebooks/import-pdf', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
        credentials: 'include',
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Falha ao importar PDF.');
      }
      setSourcePdfFileName(data.fileName || '');
      setSourcePdfUrl(data.pdfUrl || '');
      if (!ebTitle) {
        setEbTitle(file.name.replace(/\.pdf$/i, ''));
      }
      if (Array.isArray(data.pages) && data.pages.length > 0) {
        setEbPages(data.pages);
        setActivePageIndex(0);
        setPdfNotice(
          `PDF importado com sucesso (${data.pageCount} página(s)). Conteúdo pronto para edição abaixo.`
        );
      } else {
        setPdfNotice(
          data.warning ||
            'PDF anexado para visualização. Continue criando as páginas abaixo ou use a IA para estruturar o texto.'
        );
      }
    } catch (err: any) {
      setStudioError(err?.message || 'Erro ao importar arquivo PDF.');
    } finally {
      setPdfUploading(false);
    }
  };

  const handleAiEbookAction = async (
    action: 'generate_book' | 'suggest_chapters' | 'organize_and_review' | 'suggest_meta'
  ) => {
    setStudioError('');
    setStudioStatus('');
    const topic = aiThemeInput.trim() || ebTitle.trim() || ebDesc.trim();
    if (!topic && action === 'generate_book') {
      setStudioError('Informe um tema ou assunto para a IA criar o e-book.');
      return;
    }
    setAiLoading(true);
    try {
      const currentChapters = pagesToChapters(ebPages);
      const res = await apiFetch<{
        suggestedTitle: string;
        suggestedSubtitle: string;
        suggestedDescription: string;
        chapters: EbookChapter[];
        notes: string;
      }>('/api/ai/ebook-assist', {
        method: 'POST',
        body: JSON.stringify({
          action,
          themeOrTopic: topic || 'Vida Cristã e Fé',
          currentTitle: ebTitle,
          currentSubtitle: ebSubtitle,
          currentDescription: ebDesc,
          currentChapters,
        }),
      });

      if (action === 'generate_book' || action === 'suggest_meta' || !ebTitle.trim()) {
        setEbTitle(res.suggestedTitle);
        setEbSubtitle(res.suggestedSubtitle);
        setEbDesc(res.suggestedDescription);
      }
      if (action !== 'suggest_meta' && res.chapters?.length > 0) {
        setEbPages(chaptersToPages(res.chapters));
        setActivePageIndex(0);
      }
      setStudioStatus(res.notes || 'Sugestões aplicadas. Revise e edite como desejar.');
    } catch (err: any) {
      setStudioError(err?.message || 'Erro ao consultar assistente de IA editorial.');
    } finally {
      setAiLoading(false);
    }
  };

  const currentPage = ebPages[activePageIndex] || ebPages[0];

  const updateActivePage = (updater: (page: EbookPage) => EbookPage) => {
    setEbPages((prev) => prev.map((pg, idx) => (idx === activePageIndex ? updater(pg) : pg)));
  };

  const addBlockToCurrentPage = (kind: EbookPageBlock['kind']) => {
    const newBlock: EbookPageBlock =
      kind === 'table'
        ? {
            id: makeId('blk'),
            kind: 'table',
            rows: [
              ['Tópico', 'Referência Bíblica'],
              ['Fé', 'Hebreus 11:1'],
            ],
          }
        : kind === 'link'
          ? { id: makeId('blk'), kind: 'link', text: 'Recurso complementar', url: 'https://' }
          : kind === 'image'
            ? { id: makeId('blk'), kind: 'image', url: '', caption: 'Ilustração do capítulo' }
            : { id: makeId('blk'), kind, text: '', bold: kind === 'heading', italic: kind === 'quote' };

    updateActivePage((pg) => ({
      ...pg,
      blocks: [...pg.blocks, newBlock],
    }));
  };

  const addNewPage = () => {
    const nextNum = ebPages.length + 1;
    setEbPages((prev) => [
      ...prev,
      {
        id: makeId('pg'),
        title: `Página ${nextNum}`,
        blocks: [{ id: makeId('blk'), kind: 'paragraph', text: '' }],
      },
    ]);
    setActivePageIndex(ebPages.length);
  };

  const deletePage = (idx: number) => {
    if (ebPages.length <= 1) return;
    setEbPages((prev) => prev.filter((_, i) => i !== idx));
    setActivePageIndex((prev) => Math.max(0, Math.min(prev, ebPages.length - 2)));
  };

  const handleSaveEbook = async (e: React.FormEvent) => {
    e.preventDefault();
    setStudioError('');
    if (!ebTitle.trim()) {
      setStudioError('Informe o título do e-book.');
      return;
    }
    setSavingBook(true);
    try {
      const payload = {
        title: ebTitle.trim(),
        subtitle: ebSubtitle.trim(),
        authorName: ebAuthorName.trim() || currentUser.displayName,
        description: ebDesc.trim(),
        category: ebCategory,
        coverUrl: ebCover,
        logoUrl: ebLogoUrl,
        headerText: ebHeaderText,
        footerText: ebFooterText,
        pages: ebPages,
        chapters: pagesToChapters(ebPages),
        sourcePdfFileName,
        visibility: ebVisibility,
      };
      if (editingBookId) {
        await apiFetch(`/api/ebooks/${editingBookId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/ebooks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowStudio(false);
      resetStudio();
      await loadData();
    } catch (err: any) {
      setStudioError(err?.message || 'Não foi possível salvar o e-book.');
    } finally {
      setSavingBook(false);
    }
  };

  const handleDeleteBook = async (id: string) => {
    await apiFetch(`/api/ebooks/${id}`, { method: 'DELETE' });
    setReadingBook(null);
    await loadData();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 cf-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-wider text-amber-300 uppercase">
            Edificação & Publicações
          </p>
          <h1 className="font-display text-3xl font-bold text-white">Estudo Bíblico & E-books</h1>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800 w-fit">
          <button
            type="button"
            onClick={() => setSection('bible')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              section === 'bible' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Estudo da Bíblia
          </button>
          <button
            type="button"
            onClick={() => setSection('ebooks')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              section === 'ebooks' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            E-books Cristãos ({ebooks.length})
          </button>
        </div>
      </div>

      {section === 'bible' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Scripture Reader */}
          <div className="lg:col-span-7 cf-surface rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                value={selectedPassageId}
                onChange={(e) => {
                  const next = BIBLE_PASSAGES.find((p) => p.id === e.target.value);
                  setSelectedPassageId(e.target.value);
                  if (next?.verses[0]) setSelectedVerse(next.verses[0].num);
                  setStudyInsight(null);
                }}
                aria-label="Selecionar passagem bíblica"
                className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm font-semibold text-white"
              >
                {BIBLE_PASSAGES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={aiStudyLoading}
                onClick={handleAiBibleStudy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-xs font-semibold text-blue-300"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {aiStudyLoading
                    ? 'Estudando...'
                    : `Explicar ${passage.book} ${passage.chapter}:${selectedVerse}`}
                </span>
              </button>
            </div>

            <div className="space-y-2.5">
              {passage.verses.map((v) => {
                const isSelected = selectedVerse === v.num;
                return (
                  <button
                    key={v.num}
                    type="button"
                    onClick={() => setSelectedVerse(v.num)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors flex gap-3 ${
                      isSelected
                        ? 'bg-amber-950/25 border-amber-500/50 text-white'
                        : 'bg-slate-900/40 border-transparent hover:bg-slate-900/80 text-slate-200'
                    }`}
                  >
                    <span className="font-mono text-xs font-bold text-amber-300 mt-1 tabular-nums">
                      {v.num}
                    </span>
                    <span className="text-sm sm:text-base leading-relaxed">{v.text}</span>
                  </button>
                );
              })}
            </div>

            {studyInsight && (
              <div className="p-4 rounded-xl bg-blue-950/30 border border-blue-800/40 space-y-2">
                <div className="text-xs font-bold text-blue-300">{studyInsight.title}</div>
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                  {studyInsight.content}
                </p>
              </div>
            )}
          </div>

          {/* Personal Bible Notes */}
          <div className="lg:col-span-5 cf-surface rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <BookMarked className="w-4 h-4 text-amber-300" />
              <span>Anotações de Estudo</span>
            </h2>

            <form onSubmit={handleSaveNote} className="space-y-3">
              <div className="text-xs text-amber-300 font-medium">
                Referência selecionada: {passage.book} {passage.chapter}:{selectedVerse}
              </div>
              <textarea
                rows={3}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Escreva o que Deus falou ao seu coração neste versículo..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
              >
                Salvar anotação bíblica
              </button>
            </form>

            <div className="space-y-2.5 pt-3 border-t border-slate-800">
              {notes.length === 0 ? (
                <p className="text-xs text-slate-400">Suas anotações aparecerão aqui.</p>
              ) : (
                notes.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-amber-300">
                        {n.book} {n.chapter}:{n.verse}
                      </div>
                      <p className="text-xs text-slate-200">{n.note}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(n.id)}
                      className="text-slate-400 hover:text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 3 Creation Modes Launcher */}
          <div className="grid sm:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => openStudioForNew('scratch')}
              className="cf-surface cf-ps-focus rounded-2xl p-5 text-left space-y-2 hover:border-blue-500/60 border border-slate-800 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 flex items-center justify-center">
                <Plus className="w-5 h-5" />
              </div>
              <div className="font-display text-base font-bold text-white">Criar E-book do Zero</div>
              <p className="text-xs text-slate-400">
                Editor visual completo por páginas com títulos, tabelas, imagens, capa e PDF.
              </p>
            </button>

            <button
              type="button"
              onClick={() => openStudioForNew('pdf')}
              className="cf-surface cf-ps-focus rounded-2xl p-5 text-left space-y-2 hover:border-amber-500/60 border border-slate-800 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-300 flex items-center justify-center">
                <FileUp className="w-5 h-5" />
              </div>
              <div className="font-display text-base font-bold text-white">Importar / Anexar PDF</div>
              <p className="text-xs text-slate-400">
                Envie um PDF, visualize o documento, importe o texto editável e exporte revisado.
              </p>
            </button>

            <button
              type="button"
              onClick={() => openStudioForNew('ai')}
              className="cf-surface cf-ps-focus rounded-2xl p-5 text-left space-y-2 hover:border-emerald-500/60 border border-slate-800 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-300 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="font-display text-base font-bold text-white">Criar com Ajuda de IA</div>
              <p className="text-xs text-slate-400">
                Gere capítulos, títulos, descrições e revise textos com inteligência editorial.
              </p>
            </button>
          </div>

          {ebooks.length === 0 ? (
            <div className="cf-surface rounded-2xl p-12 text-center space-y-3">
              <BookOpen className="w-8 h-8 text-amber-300 mx-auto" />
              <h2 className="font-display text-lg font-semibold text-white">
                Nenhum e-book publicado ainda
              </h2>
              <p className="text-sm text-slate-400">
                Escolha uma das opções acima para produzir o primeiro e-book da comunidade.
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {ebooks.map((eb) => {
                const pagesCount = eb.pages?.length || eb.chapters?.length || 1;
                return (
                  <article
                    key={eb.id}
                    className="cf-surface cf-ps-focus rounded-2xl p-5 flex gap-4 justify-between"
                  >
                    <SafeImage
                      src={eb.coverUrl}
                      alt={eb.title}
                      className="w-24 h-36 rounded-xl object-cover shrink-0 border border-slate-700"
                    />
                    <div className="flex flex-col justify-between min-w-0 flex-1 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-amber-300 font-medium truncate">
                            {eb.category || 'Devocional'}
                          </span>
                          {eb.visibility !== 'public' && (
                            <span className="inline-flex items-center gap-1 text-slate-400 shrink-0">
                              <Lock className="w-3 h-3" />
                              {eb.visibility === 'private' ? 'Privado' : 'Rascunho'}
                            </span>
                          )}
                        </div>
                        <h2 className="font-display font-bold text-base text-white line-clamp-2">
                          {eb.title}
                        </h2>
                        <p className="text-xs text-slate-400 line-clamp-2">{eb.subtitle}</p>
                        <button
                          type="button"
                          onClick={() => onOpenUserProfile(eb.authorId)}
                          className="text-xs text-blue-300 hover:underline block truncate"
                        >
                          Por {eb.authorName || eb.authorDisplayName}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReadingBook(eb)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Ler ({pagesCount} pág.)</span>
                        </button>
                        {eb.authorId === currentUser.id && (
                          <button
                            type="button"
                            onClick={() => openStudioForEdit(eb)}
                            aria-label={`Editar ${eb.title}`}
                            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* E-book Reader Modal */}
      {readingBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label={readingBook.title}
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div className="flex items-start gap-4 min-w-0">
                <SafeImage
                  src={readingBook.coverUrl}
                  alt={readingBook.title}
                  className="w-16 h-24 rounded-lg object-cover border border-slate-700 shrink-0"
                />
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-semibold text-amber-300">
                    {readingBook.category || 'E-book Cristão'}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white">{readingBook.title}</h2>
                  <p className="text-sm text-slate-400">
                    {readingBook.subtitle ? `${readingBook.subtitle} · ` : ''}Por{' '}
                    {readingBook.authorName || readingBook.authorDisplayName}
                  </p>
                  {readingBook.description && (
                    <p className="text-xs text-slate-300 pt-1">{readingBook.description}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    exportEbookToPdf({
                      title: readingBook.title,
                      subtitle: readingBook.subtitle,
                      authorName: readingBook.authorName || readingBook.authorDisplayName,
                      category: readingBook.category || 'Devocional',
                      description: readingBook.description || '',
                      headerText: readingBook.headerText || '',
                      footerText: readingBook.footerText || '',
                      pages: readingBook.pages?.length
                        ? readingBook.pages
                        : chaptersToPages(readingBook.chapters),
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar PDF</span>
                </button>
                {readingBook.authorId === currentUser.id && (
                  <button
                    type="button"
                    onClick={() => handleDeleteBook(readingBook.id)}
                    aria-label="Excluir e-book"
                    className="p-2 rounded-xl text-red-300 hover:bg-red-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReadingBook(null)}
                  className="p-2 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {readingBook.sourcePdfUrl && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-blue-300 flex items-center gap-1.5">
                  <FileText className="w-4 h-4" />
                  <span>PDF Original Anexado</span>
                </div>
                <iframe
                  src={readingBook.sourcePdfUrl}
                  title={`PDF de ${readingBook.title}`}
                  className="w-full h-72 rounded-xl border border-slate-800 bg-slate-950"
                />
              </div>
            )}

            <EbookPagesRenderer
              title={readingBook.title}
              headerText={readingBook.headerText}
              footerText={readingBook.footerText}
              logoUrl={readingBook.logoUrl}
              pages={
                readingBook.pages?.length ? readingBook.pages : chaptersToPages(readingBook.chapters)
              }
            />
          </div>
        </div>
      )}

      {/* Full E-book Studio Modal */}
      {showStudio && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Estúdio de E-book Cristão"
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-6xl max-h-[94vh] overflow-y-auto p-5 sm:p-6 space-y-5">
            {/* Top Studio Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  {editingBookId ? 'Editar E-book' : 'Estúdio de Produção de E-books'}
                </h2>
                <p className="text-xs text-slate-400">
                  Editor visual por páginas, importação/exportação de PDF e assistência de IA.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setStudioTab('editor')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      studioTab === 'editor' ? 'bg-blue-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    Editor Visual
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioTab('preview')}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      studioTab === 'preview' ? 'bg-blue-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Pré-visualização</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    exportEbookToPdf({
                      title: ebTitle || 'Rascunho ConectaFé',
                      subtitle: ebSubtitle,
                      authorName: ebAuthorName,
                      category: ebCategory,
                      description: ebDesc,
                      headerText: ebHeaderText,
                      footerText: ebFooterText,
                      pages: ebPages,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                >
                  <Download className="w-3.5 h-3.5 text-amber-300" />
                  <span>Exportar PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowStudio(false)}
                  aria-label="Fechar estúdio de e-book"
                  className="p-2 rounded-lg text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {studioTab === 'preview' ? (
              <div className="space-y-6">
                {/* Preview Cover Card */}
                <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col sm:flex-row gap-6 items-start">
                  <SafeImage
                    src={ebCover}
                    alt={ebTitle || 'Capa'}
                    className="w-32 h-44 rounded-xl object-cover border border-slate-700 shrink-0"
                  />
                  <div className="space-y-2 flex-1">
                    {ebLogoUrl && (
                      <SafeImage
                        src={ebLogoUrl}
                        alt="Logotipo"
                        className="h-9 w-auto rounded object-contain"
                      />
                    )}
                    <div className="text-xs font-semibold text-amber-300 uppercase">{ebCategory}</div>
                    <h3 className="font-display text-2xl font-bold text-white">
                      {ebTitle || 'Título do E-book'}
                    </h3>
                    {ebSubtitle && <p className="text-sm text-slate-300">{ebSubtitle}</p>}
                    <p className="text-xs text-blue-300">Por {ebAuthorName || currentUser.displayName}</p>
                    {ebDesc && <p className="text-xs text-slate-400 pt-1">{ebDesc}</p>}
                  </div>
                </div>

                <EbookPagesRenderer
                  title={ebTitle || 'E-book'}
                  headerText={ebHeaderText}
                  footerText={ebFooterText}
                  logoUrl={ebLogoUrl}
                  pages={ebPages}
                />
              </div>
            ) : (
              <form onSubmit={handleSaveEbook} className="space-y-5">
                {/* Mode Bar */}
                {!editingBookId && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-400">Modo de criação:</span>
                    {[
                      { id: 'scratch', label: 'Do zero' },
                      { id: 'pdf', label: 'Importar PDF' },
                      { id: 'ai', label: 'Com IA' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setCreationMode(m.id as any)}
                        className={`px-3 py-1.5 rounded-lg font-semibold border ${
                          creationMode === m.id
                            ? 'bg-blue-600/25 border-blue-500 text-blue-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* PDF Import Panel */}
                {(creationMode === 'pdf' || sourcePdfUrl) && (
                  <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-600/35 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-amber-300">
                          Anexar e importar conteúdo de arquivo PDF
                        </div>
                        <p className="text-[11px] text-slate-400">
                          O texto extraível do PDF será convertido em páginas editáveis abaixo.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white cursor-pointer">
                        <FileUp className="w-4 h-4" />
                        <span>{pdfUploading ? 'Processando PDF...' : 'Selecionar PDF'}</span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          onChange={handleImportPdf}
                          className="sr-only"
                        />
                      </label>
                    </div>
                    {pdfNotice && <p className="text-xs text-amber-200">{pdfNotice}</p>}
                    {sourcePdfUrl && (
                      <iframe
                        src={sourcePdfUrl}
                        title="Prévia do PDF importado"
                        className="w-full h-56 rounded-xl border border-slate-800 bg-slate-950"
                      />
                    )}
                  </div>
                )}

                {/* AI Book Generator & Editorial Assistant */}
                <div className="p-4 rounded-xl bg-blue-950/25 border border-blue-700/40 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
                    <Sparkles className="w-4 h-4" />
                    <span>Assistente Editorial de IA para E-books</span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={aiThemeInput}
                      onChange={(e) => setAiThemeInput(e.target.value)}
                      placeholder="Tema ou assunto para a IA (ex: Oração no cotidiano da família cristã)..."
                      className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => handleAiEbookAction('generate_book')}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {aiLoading ? 'Gerando...' : 'Gerar E-book'}
                      </button>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => handleAiEbookAction('suggest_chapters')}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 disabled:opacity-50"
                      >
                        Sugerir capítulos
                      </button>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => handleAiEbookAction('organize_and_review')}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 disabled:opacity-50"
                      >
                        Revisar e corrigir
                      </button>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => handleAiEbookAction('suggest_meta')}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 disabled:opacity-50"
                      >
                        Sugerir título/descrição
                      </button>
                    </div>
                  </div>
                  {studioStatus && <p className="text-xs text-emerald-300">{studioStatus}</p>}
                </div>

                {/* 12.1 Metadata Form */}
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="eb-title" className="block text-xs text-slate-300 mb-1">
                      Nome / Título
                    </label>
                    <input
                      id="eb-title"
                      type="text"
                      required
                      value={ebTitle}
                      onChange={(e) => setEbTitle(e.target.value)}
                      placeholder="Título do E-book"
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="eb-sub" className="block text-xs text-slate-300 mb-1">
                      Subtítulo
                    </label>
                    <input
                      id="eb-sub"
                      type="text"
                      value={ebSubtitle}
                      onChange={(e) => setEbSubtitle(e.target.value)}
                      placeholder="Subtítulo complementar"
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="eb-author" className="block text-xs text-slate-300 mb-1">
                      Autor
                    </label>
                    <input
                      id="eb-author"
                      type="text"
                      value={ebAuthorName}
                      onChange={(e) => setEbAuthorName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="eb-cat" className="block text-xs text-slate-300 mb-1">
                      Categoria
                    </label>
                    <select
                      id="eb-cat"
                      value={ebCategory}
                      onChange={(e) => setEbCategory(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                    >
                      {EBOOK_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="eb-vis" className="block text-xs text-slate-300 mb-1">
                      Visibilidade
                    </label>
                    <select
                      id="eb-vis"
                      value={ebVisibility}
                      onChange={(e) => setEbVisibility(e.target.value as any)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                    >
                      <option value="public">Público no ConectaFé</option>
                      <option value="private">Privado (somente eu)</option>
                      <option value="draft">Rascunho</option>
                    </select>
                  </div>
                  <div className="flex items-end gap-2">
                    <label className="flex-1 text-center px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white cursor-pointer">
                      Capa
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) setEbCover(await uploadImageFile(f, f.name));
                        }}
                        className="sr-only"
                      />
                    </label>
                    <label className="flex-1 text-center px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white cursor-pointer">
                      {ebLogoUrl ? 'Trocar logo' : 'Logotipo'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) setEbLogoUrl(await uploadImageFile(f, f.name));
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-1">
                    <label htmlFor="eb-desc" className="block text-xs text-slate-300 mb-1">
                      Descrição
                    </label>
                    <textarea
                      id="eb-desc"
                      rows={2}
                      value={ebDesc}
                      onChange={(e) => setEbDesc(e.target.value)}
                      placeholder="Resumo do livro para os leitores..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="eb-head" className="block text-xs text-slate-300 mb-1">
                      Cabeçalho das páginas
                    </label>
                    <input
                      id="eb-head"
                      type="text"
                      value={ebHeaderText}
                      onChange={(e) => setEbHeaderText(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="eb-foot" className="block text-xs text-slate-300 mb-1">
                      Rodapé das páginas
                    </label>
                    <input
                      id="eb-foot"
                      type="text"
                      value={ebFooterText}
                      onChange={(e) => setEbFooterText(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                    />
                  </div>
                </div>

                {/* 12.3 Rich Document Page Editor */}
                <div className="grid lg:grid-cols-12 gap-4 pt-2 border-t border-slate-800">
                  {/* Page Sidebar */}
                  <div className="lg:col-span-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-300">
                        Páginas ({ebPages.length})
                      </span>
                      <button
                        type="button"
                        onClick={addNewPage}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/25 text-xs font-semibold text-blue-300 hover:bg-blue-600/35"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Quebra / Página</span>
                      </button>
                    </div>

                    <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                      {ebPages.map((pg, idx) => (
                        <div
                          key={pg.id}
                          className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                            idx === activePageIndex
                              ? 'bg-blue-950/50 border-blue-500 text-white'
                              : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                          onClick={() => setActivePageIndex(idx)}
                        >
                          <div className="min-w-0">
                            <div className="text-[10px] font-mono text-amber-300">
                              Página {idx + 1} de {ebPages.length}
                            </div>
                            <div className="text-xs font-semibold truncate">{pg.title}</div>
                          </div>
                          {ebPages.length > 1 && (
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                deletePage(idx);
                              }}
                              aria-label={`Remover página ${idx + 1}`}
                              className="p-1 text-slate-400 hover:text-red-300"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Active Page Visual Block Editor */}
                  {currentPage && (
                    <div className="lg:col-span-9 p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                        <input
                          type="text"
                          value={currentPage.title}
                          onChange={(e) =>
                            updateActivePage((pg) => ({ ...pg, title: e.target.value }))
                          }
                          aria-label="Nome da página atual"
                          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-semibold text-white w-56"
                        />

                        {/* Add Rich Elements Toolbar */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => addBlockToCurrentPage('heading')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-white"
                          >
                            <Heading1 className="w-3.5 h-3.5 text-amber-300" />
                            <span>Título</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => addBlockToCurrentPage('subtitle')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-white"
                          >
                            <Heading2 className="w-3.5 h-3.5 text-blue-300" />
                            <span>Subtítulo</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => addBlockToCurrentPage('paragraph')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-white"
                          >
                            <Type className="w-3.5 h-3.5 text-slate-300" />
                            <span>Parágrafo</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => addBlockToCurrentPage('quote')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-white"
                          >
                            <Quote className="w-3.5 h-3.5 text-amber-300" />
                            <span>Versículo/Citação</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => addBlockToCurrentPage('image')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-white"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-emerald-300" />
                            <span>Imagem</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => addBlockToCurrentPage('link')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-white"
                          >
                            <LinkIcon className="w-3.5 h-3.5 text-blue-300" />
                            <span>Link</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => addBlockToCurrentPage('table')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-white"
                          >
                            <TableIcon className="w-3.5 h-3.5 text-amber-300" />
                            <span>Tabela</span>
                          </button>
                        </div>
                      </div>

                      {/* Page Blocks List */}
                      <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                        {currentPage.blocks.map((blk, bIdx) => (
                          <div
                            key={blk.id}
                            className="p-3 rounded-xl bg-slate-950/85 border border-slate-800 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                              <span className="uppercase font-mono text-blue-300">{blk.kind}</span>
                              <div className="flex items-center gap-1">
                                {(blk.kind === 'paragraph' ||
                                  blk.kind === 'heading' ||
                                  blk.kind === 'subtitle' ||
                                  blk.kind === 'quote') && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateActivePage((pg) => ({
                                          ...pg,
                                          blocks: pg.blocks.map((item, i) =>
                                            i === bIdx ? { ...item, bold: !item.bold } : item
                                          ),
                                        }))
                                      }
                                      title="Negrito"
                                      className={`p-1 rounded ${
                                        blk.bold ? 'bg-blue-600 text-white' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      <Bold className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateActivePage((pg) => ({
                                          ...pg,
                                          blocks: pg.blocks.map((item, i) =>
                                            i === bIdx ? { ...item, italic: !item.italic } : item
                                          ),
                                        }))
                                      }
                                      title="Itálico"
                                      className={`p-1 rounded ${
                                        blk.italic ? 'bg-blue-600 text-white' : 'hover:bg-slate-800'
                                      }`}
                                    >
                                      <Italic className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  disabled={bIdx === 0}
                                  onClick={() =>
                                    updateActivePage((pg) => {
                                      const copy = [...pg.blocks];
                                      const [moved] = copy.splice(bIdx, 1);
                                      copy.splice(bIdx - 1, 0, moved);
                                      return { ...pg, blocks: copy };
                                    })
                                  }
                                  className="p-1 hover:text-white disabled:opacity-30"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={bIdx === currentPage.blocks.length - 1}
                                  onClick={() =>
                                    updateActivePage((pg) => {
                                      const copy = [...pg.blocks];
                                      const [moved] = copy.splice(bIdx, 1);
                                      copy.splice(bIdx + 1, 0, moved);
                                      return { ...pg, blocks: copy };
                                    })
                                  }
                                  className="p-1 hover:text-white disabled:opacity-30"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateActivePage((pg) => ({
                                      ...pg,
                                      blocks: pg.blocks.filter((_, i) => i !== bIdx),
                                    }))
                                  }
                                  className="p-1 hover:text-red-300"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {blk.kind === 'image' ? (
                              <div className="flex flex-wrap items-center gap-3">
                                {blk.url && (
                                  <SafeImage
                                    src={blk.url}
                                    alt={blk.caption || 'Imagem'}
                                    className="w-24 h-16 rounded-lg object-cover border border-slate-800"
                                  />
                                )}
                                <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white cursor-pointer">
                                  Enviar imagem
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={async (ev) => {
                                      const f = ev.target.files?.[0];
                                      if (!f) return;
                                      const url = await uploadImageFile(f, f.name);
                                      updateActivePage((pg) => ({
                                        ...pg,
                                        blocks: pg.blocks.map((item, i) =>
                                          i === bIdx ? { ...item, url } : item
                                        ),
                                      }));
                                    }}
                                    className="sr-only"
                                  />
                                </label>
                                <input
                                  type="text"
                                  value={blk.caption || ''}
                                  onChange={(e) =>
                                    updateActivePage((pg) => ({
                                      ...pg,
                                      blocks: pg.blocks.map((item, i) =>
                                        i === bIdx ? { ...item, caption: e.target.value } : item
                                      ),
                                    }))
                                  }
                                  placeholder="Legenda da imagem..."
                                  className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                                />
                              </div>
                            ) : blk.kind === 'link' ? (
                              <div className="grid sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={blk.text || ''}
                                  onChange={(e) =>
                                    updateActivePage((pg) => ({
                                      ...pg,
                                      blocks: pg.blocks.map((item, i) =>
                                        i === bIdx ? { ...item, text: e.target.value } : item
                                      ),
                                    }))
                                  }
                                  placeholder="Texto do link"
                                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                                />
                                <input
                                  type="url"
                                  value={blk.url || ''}
                                  onChange={(e) =>
                                    updateActivePage((pg) => ({
                                      ...pg,
                                      blocks: pg.blocks.map((item, i) =>
                                        i === bIdx ? { ...item, url: e.target.value } : item
                                      ),
                                    }))
                                  }
                                  placeholder="https://..."
                                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                                />
                              </div>
                            ) : blk.kind === 'table' ? (
                              <div className="space-y-2">
                                {(blk.rows || []).map((row, rIdx) => (
                                  <div key={rIdx} className="grid grid-cols-2 gap-2">
                                    {row.map((cell, cIdx) => (
                                      <input
                                        key={cIdx}
                                        type="text"
                                        value={cell}
                                        onChange={(e) =>
                                          updateActivePage((pg) => ({
                                            ...pg,
                                            blocks: pg.blocks.map((item, i) => {
                                              if (i !== bIdx) return item;
                                              const nextRows = (item.rows || []).map((r, ri) =>
                                                ri === rIdx
                                                  ? r.map((c, ci) => (ci === cIdx ? e.target.value : c))
                                                  : r
                                              );
                                              return { ...item, rows: nextRows };
                                            }),
                                          }))
                                        }
                                        className="px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-xs text-white"
                                      />
                                    ))}
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateActivePage((pg) => ({
                                      ...pg,
                                      blocks: pg.blocks.map((item, i) =>
                                        i === bIdx
                                          ? { ...item, rows: [...(item.rows || []), ['', '']] }
                                          : item
                                      ),
                                    }))
                                  }
                                  className="text-[11px] text-blue-400 hover:text-blue-300"
                                >
                                  + Adicionar linha na tabela
                                </button>
                              </div>
                            ) : (
                              <textarea
                                rows={blk.kind === 'paragraph' ? 3 : 1}
                                value={blk.text || ''}
                                onChange={(e) =>
                                  updateActivePage((pg) => ({
                                    ...pg,
                                    blocks: pg.blocks.map((item, i) =>
                                      i === bIdx ? { ...item, text: e.target.value } : item
                                    ),
                                  }))
                                }
                                placeholder={
                                  blk.kind === 'heading'
                                    ? 'Título do capítulo ou seção...'
                                    : blk.kind === 'subtitle'
                                      ? 'Subtítulo...'
                                      : blk.kind === 'quote'
                                        ? 'Versículo ou citação...'
                                        : 'Escreva o parágrafo...'
                                }
                                className={`w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white ${
                                  blk.bold ? 'font-bold' : ''
                                } ${blk.italic ? 'italic' : ''}`}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {studioError && <p className="text-xs text-red-400">{studioError}</p>}

                <div className="flex flex-wrap justify-end gap-3 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowStudio(false)}
                    className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingBook}
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {savingBook
                      ? 'Salvando...'
                      : ebVisibility === 'public'
                        ? 'Publicar E-book'
                        : ebVisibility === 'private'
                          ? 'Salvar como Privado'
                          : 'Salvar Rascunho'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EbookPagesRenderer({
  title,
  headerText,
  footerText,
  logoUrl,
  pages,
}: {
  title: string;
  headerText?: string;
  footerText?: string;
  logoUrl?: string;
  pages: EbookPage[];
}) {
  return (
    <div className="space-y-6">
      {pages.map((pg, idx) => (
        <section
          key={pg.id || idx}
          className="rounded-2xl border border-slate-800 bg-[#080d1a] p-6 sm:p-8 space-y-5 shadow-lg"
        >
          {/* Page Header */}
          <div className="flex items-center justify-between gap-4 border-b border-slate-800/80 pb-3 text-[11px] text-slate-400">
            <div className="flex items-center gap-2">
              {logoUrl && (
                <SafeImage src={logoUrl} alt={title} className="w-5 h-5 rounded object-cover" />
              )}
              <span>{headerText || title}</span>
            </div>
            <span className="font-mono text-amber-300">{pg.title}</span>
          </div>

          {/* Formatted Blocks */}
          <div className="space-y-4">
            {pg.blocks.map((blk, bIdx) => {
              const weightCls = `${blk.bold ? 'font-bold' : ''} ${blk.italic ? 'italic' : ''}`;
              if (blk.kind === 'heading') {
                return (
                  <h3
                    key={blk.id || bIdx}
                    className={`font-display text-xl sm:text-2xl text-white ${weightCls}`}
                  >
                    {blk.text}
                  </h3>
                );
              }
              if (blk.kind === 'subtitle') {
                return (
                  <h4 key={blk.id || bIdx} className={`font-display text-base text-blue-300 ${weightCls}`}>
                    {blk.text}
                  </h4>
                );
              }
              if (blk.kind === 'quote') {
                return (
                  <blockquote
                    key={blk.id || bIdx}
                    className={`border-l-2 border-amber-400 pl-4 py-1 text-sm text-amber-200 ${weightCls}`}
                  >
                    {blk.text}
                  </blockquote>
                );
              }
              if (blk.kind === 'image' && blk.url) {
                return (
                  <figure key={blk.id || bIdx} className="space-y-1.5">
                    <SafeImage
                      src={blk.url}
                      alt={blk.caption || 'Imagem do capítulo'}
                      className="max-h-72 rounded-xl object-contain border border-slate-800"
                    />
                    {blk.caption && <figcaption className="text-xs text-slate-400">{blk.caption}</figcaption>}
                  </figure>
                );
              }
              if (blk.kind === 'link' && blk.url) {
                return (
                  <div key={blk.id || bIdx}>
                    <a
                      href={blk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-blue-400 hover:underline"
                    >
                      {blk.text || blk.url}
                    </a>
                  </div>
                );
              }
              if (blk.kind === 'table' && blk.rows?.length) {
                return (
                  <div key={blk.id || bIdx} className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse border border-slate-800">
                      <tbody>
                        {blk.rows.map((r, ri) => (
                          <tr
                            key={ri}
                            className={ri === 0 ? 'bg-slate-900 font-semibold text-white' : 'text-slate-300'}
                          >
                            {r.map((cell, ci) => (
                              <td key={ci} className="border border-slate-800 px-3 py-2">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }
              return (
                <p
                  key={blk.id || bIdx}
                  className={`text-sm sm:text-base text-slate-200 leading-relaxed whitespace-pre-line ${weightCls}`}
                >
                  {blk.text}
                </p>
              );
            })}
          </div>

          {/* Page Footer + Automatic Page Number */}
          <div className="flex items-center justify-between gap-4 border-t border-slate-800/80 pt-3 text-[11px] text-slate-500">
            <span>{footerText || 'ConectaFé'}</span>
            <span className="font-mono tabular-nums">
              Página {idx + 1} de {pages.length}
            </span>
          </div>
        </section>
      ))}
    </div>
  );
}
