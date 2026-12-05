import { useState } from 'react';
import { ArrowLeft, Camera, KeyRound, Mail, UserPlus, LogIn, CheckCircle2 } from 'lucide-react';
import { apiFetch, setAuthToken, uploadImageFile } from '../services/api';
import { signInWithGooglePopup } from '../services/firebaseAuth';
import type { User } from '../types';
import { ImageCropModal } from './ImageCropModal';
import { SafeImage } from './SafeImage';

interface AuthScreenProps {
  hasDeviceAccounts: boolean;
  onBackToSwitcher: () => void;
  onAuthenticated: (user: User, token: string) => void;
}

export function AuthScreen({
  hasDeviceAccounts,
  onBackToSwitcher,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [bio, setBio] = useState('');
  const [avatarPreview, setAvatarPreview] = useState('');
  const [avatarBlob, setAvatarBlob] = useState<Blob | null>(null);
  const [showCrop, setShowCrop] = useState(false);

  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<string | null>(null);
  const [pendingSession, setPendingSession] = useState<{ user: User; token: string } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      onAuthenticated(res.user, res.token);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível entrar.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User; recoveryCode: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({ username, displayName, email, password, bio }),
        }
      );
      let finalUser = res.user;
      if (avatarBlob) {
        setAuthToken(res.token);
        const uploadedUrl = await uploadImageFile(avatarBlob, 'avatar.png');
        const upd = await apiFetch<{ user: User }>('/api/users/me', {
          method: 'PUT',
          body: JSON.stringify({ avatarUrl: uploadedUrl }),
        });
        finalUser = upd.user;
      }
      setIssuedRecoveryCode(res.recoveryCode);
      setPendingSession({ user: finalUser, token: res.token });
    } catch (err: any) {
      setError(err?.message || 'Não foi possível criar a conta.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const idToken = await signInWithGooglePopup();
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      onAuthenticated(res.user, res.token);
    } catch (err: any) {
      setError(err?.message || 'Login com Google cancelado ou indisponível.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User; newRecoveryCode: string }>(
        '/api/auth/recover',
        {
          method: 'POST',
          body: JSON.stringify({
            identifier,
            recoveryCode: recoveryCodeInput,
            newPassword,
          }),
        }
      );
      setIssuedRecoveryCode(res.newRecoveryCode);
      setPendingSession({ user: res.user, token: res.token });
    } catch (err: any) {
      setError(err?.message || 'Não foi possível recuperar o acesso.');
    } finally {
      setLoading(false);
    }
  };

  if (issuedRecoveryCode && pendingSession) {
    return (
      <div className="min-h-screen cf-ambient-bg flex items-center justify-center p-6">
        <div className="cf-surface-elevated rounded-2xl max-w-md w-full p-8 space-y-6 text-center cf-fade-in">
          <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-emerald-400" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-white">Conta pronta no ConectaFé</h2>
            <p className="text-sm text-slate-300">
              Guarde seu código pessoal de recuperação de acesso em local seguro:
            </p>
          </div>
          <div className="py-4 px-5 rounded-xl bg-[#05070d] border border-slate-700 font-mono text-xl tracking-widest text-amber-300 select-all">
            {issuedRecoveryCode}
          </div>
          <button
            type="button"
            onClick={() => onAuthenticated(pendingSession.user, pendingSession.token)}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors"
          >
            Entrar no ConectaFé
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#05070d] grid lg:grid-cols-2">
      {/* Left Cinematic Visual Panel */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 overflow-hidden bg-[#070b14]">
        <img
          src="/src/assets/images/auth_hero_sanctuary_1796497607473.jpg"
          alt="Santuário ConectaFé"
          className="absolute inset-0 w-full h-full object-cover opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#05070d] via-[#05070d]/55 to-[#05070d]/35" />

        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/assets/aistudio/LOGO_WORLD_WITH_GOD_66d9661f.png"
            alt="ConectaFé"
            className="w-10 h-10 rounded-xl object-cover border border-white/15"
          />
          <span className="font-display text-xl font-bold tracking-wide text-white">ConectaFé</span>
        </div>

        <div className="relative z-10 max-w-lg space-y-4">
          <h1 className="font-display text-4xl font-bold leading-tight text-white">
            Fé vivida em comunidade, com propósito e verdade.
          </h1>
          <p className="text-base text-slate-300 leading-relaxed">
            Compartilhe devocionais, testemunhos, vídeos cristãos, participe de canais, chamadas ao vivo e produza estudos bíblicos e e-books.
          </p>
        </div>
      </div>

      {/* Right Minimalist Auth Form */}
      <div className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16 bg-[#070a12]">
        <div className="max-w-md w-full mx-auto space-y-7 cf-fade-in">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 lg:hidden">
              <img
                src="/assets/aistudio/LOGO_WORLD_WITH_GOD_66d9661f.png"
                alt="ConectaFé"
                className="w-8 h-8 rounded-lg object-cover"
              />
              <span className="font-display text-lg font-bold text-white">ConectaFé</span>
            </div>
            {hasDeviceAccounts && (
              <button
                type="button"
                onClick={onBackToSwitcher}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Trocar usuário do dispositivo</span>
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {mode === 'login' && 'Entrar na sua conta'}
              {mode === 'register' && 'Criar conta no ConectaFé'}
              {mode === 'recover' && 'Recuperação de acesso'}
            </h2>
            <p className="text-sm text-slate-400">
              {mode === 'login' && 'Acesse seu perfil, canais, devocionais e mensagens.'}
              {mode === 'register' && 'Configure sua identidade cristã na rede social.'}
              {mode === 'recover' && 'Use seu código pessoal de recuperação para definir nova senha.'}
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Criar conta
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('recover');
                setError('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'recover' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Recuperar
            </button>
          </div>

          {/* Google Sign-In */}
          {mode !== 'recover' && (
            <>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>Entrar com Google</span>
              </button>

              <div className="flex items-center gap-3 text-xs text-slate-500">
                <div className="h-px flex-1 bg-slate-800" />
                <span>ou continue com sua conta</span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>
            </>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-950/50 border border-red-800/60 text-xs text-red-200">
              {error}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="login-id" className="block text-xs font-medium text-slate-300 mb-1.5">
                  E-mail ou nome de usuário
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    id="login-id"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="seu.usuario ou voce@email.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="login-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Senha
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    id="login-pass"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Sua senha"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{loading ? 'Entrando...' : 'Entrar'}</span>
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full overflow-hidden border border-slate-700 shrink-0">
                  <SafeImage
                    src={avatarPreview || '/assets/aistudio/LOGO_WORLD_WITH_GOD_66d9661f.png'}
                    alt="Prévia do perfil"
                    className="w-full h-full object-cover"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowCrop(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors"
                >
                  <Camera className="w-4 h-4 text-blue-400" />
                  <span>Ajustar foto de perfil</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-display" className="block text-xs font-medium text-slate-300 mb-1">
                    Nome de exibição
                  </label>
                  <input
                    id="reg-display"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Seu nome"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="reg-user" className="block text-xs font-medium text-slate-300 mb-1">
                    Nome de usuário (nick)
                  </label>
                  <input
                    id="reg-user"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="ex: ana.cristo"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-xs font-medium text-slate-300 mb-1">
                  E-mail
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@exemplo.com"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label htmlFor="reg-pass" className="block text-xs font-medium text-slate-300 mb-1">
                  Senha (mín. 6 caracteres)
                </label>
                <input
                  id="reg-pass"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Crie uma senha forte"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label htmlFor="reg-bio" className="block text-xs font-medium text-slate-300 mb-1">
                  Biografia
                </label>
                <textarea
                  id="reg-bio"
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Conte um pouco sobre sua caminhada com Cristo..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                <span>{loading ? 'Criando conta...' : 'Criar minha conta'}</span>
              </button>
            </form>
          )}

          {mode === 'recover' && (
            <form onSubmit={handleRecover} className="space-y-4">
              <div>
                <label htmlFor="rec-id" className="block text-xs font-medium text-slate-300 mb-1">
                  E-mail ou nome de usuário
                </label>
                <input
                  id="rec-id"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ex: lucas.fe"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="rec-code" className="block text-xs font-medium text-slate-300 mb-1">
                  Código de recuperação
                </label>
                <input
                  id="rec-code"
                  type="text"
                  required
                  value={recoveryCodeInput}
                  onChange={(e) => setRecoveryCodeInput(e.target.value)}
                  placeholder="REC-XXXXXX"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm font-mono text-white uppercase focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="rec-pass" className="block text-xs font-medium text-slate-300 mb-1">
                  Nova senha
                </label>
                <input
                  id="rec-pass"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors disabled:opacity-60"
              >
                {loading ? 'Redefinindo...' : 'Redefinir senha e entrar'}
              </button>
            </form>
          )}
        </div>
      </div>

      {showCrop && (
        <ImageCropModal
          title="Recortar foto de perfil"
          aspect="square"
          initialImageUrl={avatarPreview || '/assets/aistudio/LOGO_WORLD_WITH_GOD_66d9661f.png'}
          onClose={() => setShowCrop(false)}
          onSaveBlob={async (blob) => {
            setAvatarBlob(blob);
            setAvatarPreview(URL.createObjectURL(blob));
          }}
        />
      )}
    </div>
  );
}
