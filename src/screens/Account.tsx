import { useRef, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { appUrl, cloud, cloudMessage } from "../lib/cloud";
import type { Phase } from "../lib/store";

interface Props {
  session: Session | null | undefined;
  phase: Phase;
}

export function Account({ session, phase }: Props) {
  return (
    <>
      <div className="screen__head">
        <div>
          <h1 tabIndex={-1}>Conta</h1>
          <p className="lead">
            {session
              ? "Seus dados estão na nuvem e aparecem em qualquer aparelho em que você entrar."
              : "Sem conta, tudo fica só neste aparelho. Com conta, a turma manda o comprovante pelo celular."}
          </p>
        </div>
      </div>
      <div className="split">
        {session ? <SignedIn email={session.user.email ?? ""} phase={phase} /> : <SignInForm />}
        <section className="account-why" aria-labelledby="porque-titulo">
          <h2 id="porque-titulo">O que muda com a conta</h2>
          <ol className="steps">
            <li>
              <b>Um link para o grupo.</b> Em Pagamentos aparece o link da turma, pronto para mandar no WhatsApp.
            </li>
            <li>
              <b>Cada um anexa o próprio comprovante.</b> Pelo link, a pessoa vê o PIX, paga e anexa no nome dela. Ninguém precisa de conta.
            </li>
            <li>
              <b>Você confere aqui.</b> O comprovante chega em análise na hora; você confirma e o nome ganha o check verde.
            </li>
          </ol>
          <p className="help">A turma vê só os nomes de quem vai e quem já pagou. Os níveis ficam só com você.</p>
        </section>
      </div>
    </>
  );
}

function SignedIn({ email, phase }: { email: string; phase: Phase }) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="well tray-form" aria-labelledby="conectado-titulo">
      <h2 id="conectado-titulo">Conectado</h2>
      <p>
        Entrou como <b className="account__email">{email}</b>.
      </p>
      <p className="help">
        {phase === "online"
          ? "Tudo o que você muda vai para a nuvem na hora."
          : phase === "loading"
            ? "Abrindo seus dados…"
            : "A conta não abriu. Confira a internet."}
      </p>
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await cloud?.auth.signOut();
          setBusy(false);
          location.hash = "#elenco";
        }}
      >
        Sair da conta
      </button>
      <p className="help">Ao sair, o app volta a mostrar o que está guardado só neste aparelho.</p>
    </section>
  );
}

function SignInForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"in" | "up" | null>(null);
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const check = () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Escreva o seu e-mail.";
    if (password.length < 6) return "A senha precisa de pelo menos 6 caracteres.";
    return null;
  };

  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    const problem = check();
    if (problem) {
      setMessage({ kind: "error", text: problem });
      emailRef.current?.focus();
      return;
    }
    if (!cloud) return;
    setBusy("in");
    setMessage(null);
    const { error } = await cloud.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(null);
    if (error) setMessage({ kind: "error", text: cloudMessage(error) });
    else location.hash = "#pagamentos";
  };

  const signUp = async () => {
    const problem = check();
    if (problem) {
      setMessage({ kind: "error", text: problem });
      return;
    }
    if (!cloud) return;
    setBusy("up");
    setMessage(null);
    const { data, error } = await cloud.auth.signUp({
      email: email.trim(),
      password,
      options: appUrl() ? { emailRedirectTo: appUrl() } : undefined,
    });
    setBusy(null);
    if (error) {
      setMessage({ kind: "error", text: cloudMessage(error) });
      return;
    }
    if (data.session) {
      location.hash = "#pagamentos";
      return;
    }
    setMessage({
      kind: "ok",
      text: `Conta criada. Mandamos um link para ${email.trim()}: abra o e-mail, confirme e depois clique em Entrar aqui.`,
    });
  };

  return (
    <form className="well tray-form" onSubmit={signIn} noValidate aria-labelledby="entrar-titulo">
      <h2 id="entrar-titulo">Entrar</h2>
      <div className="field">
        <label htmlFor="conta-email">E-mail</label>
        <input
          ref={emailRef}
          id="conta-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="conta-senha">Senha</label>
        <input
          id="conta-senha"
          name="senha"
          type="password"
          autoComplete="current-password"
          className="input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-describedby="conta-senha-ajuda"
        />
        <p id="conta-senha-ajuda" className="help">
          Pelo menos 6 caracteres. Para criar a conta, escolha uma agora.
        </p>
      </div>
      <p className={message?.kind === "error" ? "help help--error" : "help help--ok"} role={message ? "alert" : undefined}>
        {message?.text}
      </p>
      <div className="account__actions">
        <button type="submit" className="btn btn--primary" disabled={!!busy} aria-busy={busy === "in" || undefined}>
          {busy === "in" ? "Entrando…" : "Entrar"}
        </button>
        <button type="button" className="btn" onClick={signUp} disabled={!!busy} aria-busy={busy === "up" || undefined}>
          {busy === "up" ? "Criando…" : "Criar conta"}
        </button>
      </div>
    </form>
  );
}
