import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  MessageSquare,
  PhoneCall,
  Search,
  Send,
  UserCheck,
  UserMinus,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import type { ConversationItem, MessageItem, User } from '../types';
import { SafeImage } from './SafeImage';

interface MessagesAndFriendsViewProps {
  currentUser: User;
  initialChatUserId?: string | null;
  realtimeMessageEvent?: { conversationId: string; message: MessageItem; status: string } | null;
  onOpenUserProfile: (userId: string) => void;
  onStartDirectCall: (userId: string, callType: 'audio' | 'video') => void;
}

export function MessagesAndFriendsView({
  currentUser,
  initialChatUserId,
  realtimeMessageEvent,
  onOpenUserProfile,
  onStartDirectCall,
}: MessagesAndFriendsViewProps) {
  const [section, setSection] = useState<'messages' | 'friends' | 'search'>('messages');

  // Friends & Followers state
  const [friends, setFriends] = useState<any[]>([]);
  const [incoming, setIncoming] = useState<any[]>([]);
  const [outgoing, setOutgoing] = useState<any[]>([]);
  const [followers, setFollowers] = useState<User[]>([]);
  const [following, setFollowing] = useState<User[]>([]);

  // Search & Invite Code
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Conversations & Messages
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConv, setActiveConv] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [composeToUser, setComposeToUser] = useState<User | null>(null);
  const [dmError, setDmError] = useState('');

  const loadFriends = async () => {
    const res = await apiFetch<{
      friends: any[];
      incomingRequests: any[];
      outgoingRequests: any[];
      followers: User[];
      following: User[];
    }>('/api/friends');
    setFriends(res.friends);
    setIncoming(res.incomingRequests);
    setOutgoing(res.outgoingRequests);
    setFollowers(res.followers);
    setFollowing(res.following);
  };

  const loadConversations = async () => {
    const res = await apiFetch<{ conversations: ConversationItem[] }>('/api/conversations');
    setConversations(res.conversations);
    if (activeConv) {
      const updated = res.conversations.find((c) => c.id === activeConv.id);
      if (updated) setActiveConv(updated);
    }
  };

  const openConversation = async (conv: ConversationItem) => {
    setComposeToUser(null);
    setDmError('');
    setActiveConv(conv);
    const res = await apiFetch<{ messages: MessageItem[] }>(`/api/conversations/${conv.id}/messages`);
    setMessages(res.messages);
  };

  useEffect(() => {
    loadFriends();
    loadConversations();
  }, []);

  useEffect(() => {
    if (initialChatUserId) {
      setSection('messages');
      const existing = conversations.find((c) => c.otherUser.id === initialChatUserId);
      if (existing) {
        openConversation(existing);
      } else {
        apiFetch<{ user: User }>(`/api/users/${initialChatUserId}`)
          .then((res) => {
            setComposeToUser(res.user);
            setActiveConv(null);
            setMessages([]);
          })
          .catch(() => {});
      }
    }
  }, [initialChatUserId]);

  useEffect(() => {
    if (!realtimeMessageEvent) return;
    loadConversations();
    if (activeConv?.id === realtimeMessageEvent.conversationId) {
      setMessages((prev) =>
        prev.some((m) => m.id === realtimeMessageEvent.message.id)
          ? prev
          : [...prev, realtimeMessageEvent.message]
      );
    }
  }, [realtimeMessageEvent]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const res = await apiFetch<{ users: User[] }>(
      `/api/users/search?q=${encodeURIComponent(query)}`
    );
    setSearchResults(res.users.filter((u) => u.id !== currentUser.id));
  };

  useEffect(() => {
    if (section === 'search') {
      handleSearch();
    }
  }, [section]);

  const handleAddByInviteCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionMsg('');
    try {
      const res = await apiFetch<{ target: User }>('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: inviteCodeInput }),
      });
      setInviteCodeInput('');
      setActionMsg(`Solicitação enviada para ${res.target.displayName}!`);
      await loadFriends();
    } catch (err: any) {
      setActionMsg(err?.message || 'Código inválido.');
    }
  };

  const handleSendFriendRequest = async (targetUserId: string) => {
    setActionMsg('');
    try {
      await apiFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      setActionMsg('Solicitação de amizade enviada.');
      await loadFriends();
    } catch (err: any) {
      setActionMsg(err?.message || 'Não foi possível enviar solicitação.');
    }
  };

  const handleRespondFriend = async (friendshipId: string, accept: boolean) => {
    await apiFetch('/api/friends/respond', {
      method: 'POST',
      body: JSON.stringify({ friendshipId, accept }),
    });
    await loadFriends();
    await loadConversations();
  };

  const handleRemoveFriend = async (friendId: string) => {
    await apiFetch(`/api/friends/${friendId}`, { method: 'DELETE' });
    await loadFriends();
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    setDmError('');
    const recipientId = activeConv ? activeConv.otherUser.id : composeToUser?.id;
    if (!recipientId) return;

    try {
      const res = await apiFetch<{ conversationId: string; status: string; message: MessageItem }>(
        '/api/conversations/send',
        {
          method: 'POST',
          body: JSON.stringify({ recipientId, content: newMessage }),
        }
      );
      setNewMessage('');
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      await loadConversations();
      if (!activeConv) {
        const listRes = await apiFetch<{ conversations: ConversationItem[] }>('/api/conversations');
        const created = listRes.conversations.find((c) => c.id === res.conversationId);
        if (created) {
          setActiveConv(created);
          setComposeToUser(null);
        }
      }
    } catch (err: any) {
      setDmError(err?.message || 'Erro ao enviar mensagem.');
    }
  };

  const handleRespondConversation = async (convId: string, accept: boolean) => {
    await apiFetch(`/api/conversations/${convId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ accept }),
    });
    await loadConversations();
    if (activeConv?.id === convId) {
      setActiveConv((prev) => (prev ? { ...prev, status: accept ? 'active' : 'declined' } : null));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 cf-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-wider text-blue-400 uppercase">
            Conexões Reais
          </p>
          <h1 className="font-display text-3xl font-bold text-white">Mensagens & Amigos</h1>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800 w-fit">
          {[
            { id: 'messages', label: 'Mensagens' },
            { id: 'friends', label: `Amigos (${friends.length})` },
            { id: 'search', label: 'Encontrar Pessoas' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id as any)}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
                section === t.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {actionMsg && (
        <div className="p-3 rounded-xl bg-blue-950/50 border border-blue-800/60 text-xs text-blue-200">
          {actionMsg}
        </div>
      )}

      {section === 'messages' && (
        <div className="grid lg:grid-cols-12 gap-6 min-h-[520px]">
          {/* Conversations List */}
          <div className="lg:col-span-4 cf-surface rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-sm font-bold text-white">Conversas</h2>
              <button
                type="button"
                onClick={() => setSection('search')}
                className="text-xs text-blue-400 hover:text-blue-300"
              >
                + Nova conversa
              </button>
            </div>

            {conversations.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                Nenhuma conversa iniciada ainda.
              </p>
            ) : (
              <div className="space-y-1.5">
                {conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openConversation(c)}
                    className={`w-full p-3 rounded-xl flex items-center gap-3 text-left transition-colors ${
                      activeConv?.id === c.id
                        ? 'bg-blue-600/20 border border-blue-500/50'
                        : 'hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full overflow-hidden shrink-0">
                      <SafeImage
                        src={c.otherUser.avatarUrl}
                        alt={c.otherUser.displayName}
                        fallbackLabel={c.otherUser.displayName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {c.otherUser.displayName}
                        </span>
                        {c.status === 'pending' && (
                          <span className="text-[10px] font-semibold text-amber-300 shrink-0">
                            Pendente
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">{c.lastMessage}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Active Chat Panel */}
          <div className="lg:col-span-8 cf-surface rounded-2xl flex flex-col justify-between overflow-hidden">
            {activeConv || composeToUser ? (
              <>
                <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenUserProfile(
                        activeConv ? activeConv.otherUser.id : composeToUser!.id
                      )
                    }
                    className="flex items-center gap-3 text-left"
                  >
                    <div className="w-10 h-10 rounded-full overflow-hidden">
                      <SafeImage
                        src={activeConv ? activeConv.otherUser.avatarUrl : composeToUser!.avatarUrl}
                        alt="Usuário"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {activeConv ? activeConv.otherUser.displayName : composeToUser!.displayName}
                      </div>
                      <div className="text-xs text-slate-400">
                        @{activeConv ? activeConv.otherUser.username : composeToUser!.username}
                      </div>
                    </div>
                  </button>

                  {activeConv && activeConv.status === 'active' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartDirectCall(activeConv.otherUser.id, 'audio')}
                        aria-label="Ligar por áudio"
                        className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-emerald-400 hover:bg-slate-800"
                      >
                        <PhoneCall className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartDirectCall(activeConv.otherUser.id, 'video')}
                        aria-label="Ligar por vídeo"
                        className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-blue-400 hover:bg-slate-800"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Pending Message Request Banner */}
                {activeConv && activeConv.status === 'pending' && (
                  <div className="px-5 py-3 bg-amber-950/35 border-b border-amber-800/40 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-amber-200">
                      {activeConv.isIncomingRequest
                        ? `${activeConv.otherUser.displayName} ainda não está na sua lista de amigos e enviou uma solicitação de conversa.`
                        : 'Sua primeira mensagem foi enviada. Aguardando o destinatário aceitar a conversa.'}
                    </p>
                    {activeConv.isIncomingRequest && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRespondConversation(activeConv.id, true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> Aceitar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondConversation(activeConv.id, false)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-red-900/60 text-xs font-semibold text-slate-200"
                        >
                          <X className="w-3.5 h-3.5" /> Recusar
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[380px]">
                  {messages.map((m) => {
                    const mine = m.senderId === currentUser.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-sm space-y-1 ${
                            mine
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-900 border border-slate-800 text-slate-100'
                          }`}
                        >
                          <p className="whitespace-pre-line">{m.content}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form onSubmit={handleSendMessage} className="p-4 border-t border-slate-800 space-y-2">
                  {dmError && <p className="text-xs text-amber-300">{dmError}</p>}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      placeholder="Escreva uma mensagem..."
                      className="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="submit"
                      aria-label="Enviar mensagem"
                      className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-3">
                <MessageSquare className="w-8 h-8 text-blue-400" />
                <h2 className="font-display text-lg font-semibold text-white">
                  Selecione uma conversa
                </h2>
                <p className="text-xs text-slate-400 max-w-sm">
                  Converse em tempo real com seus amigos ou envie uma primeira solicitação de mensagem para outros irmãos da comunidade.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'friends' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            {/* Invite Code Card */}
            <div className="cf-surface rounded-2xl p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold text-white">Código de Convite</h2>
                <p className="text-xs text-slate-400">
                  Compartilhe seu código ou insira o código de um amigo para conectar na hora.
                </p>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="font-mono text-sm font-semibold text-amber-300">
                  {currentUser.inviteCode}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(currentUser.inviteCode);
                    setActionMsg('Seu código de convite foi copiado!');
                  }}
                  className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
                >
                  <Copy className="w-3.5 h-3.5" /> Copiar
                </button>
              </div>
              <form onSubmit={handleAddByInviteCode} className="flex gap-2">
                <input
                  type="text"
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value)}
                  placeholder="Inserir código (ex: CF-MARIA3)"
                  className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono uppercase text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                >
                  Adicionar
                </button>
              </form>
            </div>

            {/* Pending Friend Requests */}
            <div className="cf-surface rounded-2xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-white">
                Solicitações Recebidas ({incoming.length})
              </h2>
              {incoming.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma solicitação pendente.</p>
              ) : (
                incoming.map((req) => (
                  <div
                    key={req.id}
                    className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SafeImage
                        src={req.avatarUrl}
                        alt={req.displayName}
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {req.displayName}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">@{req.username}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRespondFriend(req.friendshipId, true)}
                        className="p-1.5 rounded-lg bg-emerald-600 text-white"
                        aria-label={`Aceitar ${req.displayName}`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespondFriend(req.friendshipId, false)}
                        className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
                        aria-label={`Recusar ${req.displayName}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
              {outgoing.length > 0 && (
                <p className="text-[11px] text-slate-400 pt-2">
                  Enviadas aguardando resposta: {outgoing.map((o) => o.displayName).join(', ')}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-6">
            {/* Friends List */}
            <div className="cf-surface rounded-2xl p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-white">
                Meus Amigos ({friends.length})
              </h2>
              {friends.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">
                  Adicione amigos pelo código de convite ou buscando pessoas.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {friends.map((f) => (
                    <div
                      key={f.id}
                      className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenUserProfile(f.id)}
                        className="flex items-center gap-3 min-w-0 text-left"
                      >
                        <SafeImage
                          src={f.avatarUrl}
                          alt={f.displayName}
                          className="w-10 h-10 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {f.displayName}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">@{f.username}</div>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setComposeToUser(f);
                            setActiveConv(null);
                            setSection('messages');
                          }}
                          aria-label={`Conversar com ${f.displayName}`}
                          className="p-1.5 rounded-lg text-blue-400 hover:bg-white/5"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveFriend(f.id)}
                          aria-label={`Remover amizade com ${f.displayName}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-300"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Separate Followers & Following */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="cf-surface rounded-2xl p-5 space-y-2">
                <h3 className="font-display text-sm font-bold text-white">
                  Seguidores ({followers.length})
                </h3>
                {followers.length === 0 ? (
                  <p className="text-xs text-slate-400">Nenhum seguidor ainda.</p>
                ) : (
                  followers.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => onOpenUserProfile(u.id)}
                      className="w-full py-1.5 text-left text-xs text-slate-200 hover:text-blue-300 truncate block"
                    >
                      {u.displayName} (@{u.username})
                    </button>
                  ))
                )}
              </div>

              <div className="cf-surface rounded-2xl p-5 space-y-2">
                <h3 className="font-display text-sm font-bold text-white">
                  Seguindo ({following.length})
                </h3>
                {following.length === 0 ? (
                  <p className="text-xs text-slate-400">Você não segue ninguém ainda.</p>
                ) : (
                  following.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => onOpenUserProfile(u.id)}
                      className="w-full py-1.5 text-left text-xs text-slate-200 hover:text-blue-300 truncate block"
                    >
                      {u.displayName} (@{u.username})
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'search' && (
        <div className="cf-surface rounded-2xl p-6 space-y-5">
          <form onSubmit={handleSearch} className="flex gap-3 max-w-xl">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Pesquisar por nome ou @nick..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
            >
              Buscar
            </button>
          </form>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {searchResults.map((u) => {
              const isFriend = friends.some((f) => f.id === u.id);
              return (
                <div
                  key={u.id}
                  className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => onOpenUserProfile(u.id)}
                    className="flex items-center gap-3 text-left"
                  >
                    <SafeImage
                      src={u.avatarUrl}
                      alt={u.displayName}
                      className="w-12 h-12 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {u.displayName}
                      </div>
                      <div className="text-xs text-slate-400 truncate">@{u.username}</div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                    {isFriend ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                        <UserCheck className="w-3.5 h-3.5" /> Amigo
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSendFriendRequest(u.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
                      >
                        <UserPlus className="w-3.5 h-3.5 text-blue-400" /> Adicionar
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setComposeToUser(u);
                        setActiveConv(null);
                        setSection('messages');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-xs text-blue-300"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Mensagem
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
