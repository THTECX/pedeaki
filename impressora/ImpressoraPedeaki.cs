// ============================================================================
// IMPRESSORA PEDE AKI - vigia de impressao (Windows 7, 8, 10 e 11)
// ----------------------------------------------------------------------------
// Fica perto do relogio e recebe os cupons do painel (PWA) em
// http://127.0.0.1:5055 (porta propria: nao disputa com o exe antigo nem com o
// PDV/impressora do Papaleguas, que usam a 5050). REGRA DE PROJETO: este programa NAO sabe o que e um
// pedido. Ele recebe BYTES prontos e entrega na impressora. Layout do cupom,
// logo, QR etc. ficam no site, que atualiza sozinho. Assim o programa da loja
// quase nunca precisa mudar - e quando mudar, atualiza sozinho (assinado).
//
// Rotas (mesmo contrato do servidor de impressao do exe antigo, com extras):
//   GET  /health              GET  /printers          GET  /status
//   POST /print               GET  /log               GET  /extras
//   POST /extras              POST /config            POST /vincular
//   POST /comando             POST /atualizar         POST /encerrar (so local)
//
// SEGURANCA: so aceita paginas do Pede Aki (cabecalho Origin) e so responde
// quando chamado como 127.0.0.1/localhost (cabecalho Host). Atualizacao so
// entra com assinatura RSA conferida pela chave publica abaixo.
//
// Compilado com o csc do .NET 3.5 (Windows 7) e do .NET 4 (Windows 10/11).
// Sem dependencias externas. Nao precisa de administrador. Ver compilar.ps1.
// ============================================================================
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.IO.Ports;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("Impressora Pede Aki")]
[assembly: System.Reflection.AssemblyProduct("Impressora Pede Aki")]
[assembly: System.Reflection.AssemblyCompany("TECX")]
[assembly: System.Reflection.AssemblyVersion(ImpressoraPedeaki.Programa.VERSAO + ".0")]
[assembly: System.Reflection.AssemblyFileVersion(ImpressoraPedeaki.Programa.VERSAO + ".0")]

namespace ImpressoraPedeaki
{
    static class Programa
    {
        public const string VERSAO = "1.0.0";
#if NET4
        public const string VARIANTE = "win10";
#else
        public const string VARIANTE = "win7";
#endif
        // chave PUBLICA da assinatura das atualizacoes (nao e segredo; a privada nunca entra no repositorio)
        public const string CHAVE_PUBLICA = "<RSAKeyValue><Modulus>28cOMPIMMUeYq1LtL/B6Y8KcreaFMNkCnSGBKgZI0v5L6ZRoKtYBIfl5xL+gcAp7pTbcsdBKGH/cEOb8u7bnsT2x4htbe74iYUwqnhWiGgWSd0T1N4zhZ8atbFvmF3QaOk2f8LwBEe3nZ4HwdEfVlMLUIkFV2dr2MVhCaBxAxbQgEnX9GNTwxu/niz7FcF/6SWk2hGTUsq5V4JA9Xu4MLW4yVOUmdyZrK7jtJS4ezdRjibdYP02QDpcNH63nf7MQLRyPNm9iggzJYeLoE7g7zGGbUYLosMXRK4tKwmos84DsyKCn9OgqhEKGdaeLbXVubC+d7zuj3dxpAujlKMAdCQ==</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>";

        public static int PORTA = 5055;
        public static bool TESTE = false;          // --teste: nao copia, nao mexe no iniciar com o Windows
        public static string PASTA_TESTE = null;   // --pasta=: dados em outro lugar (so para teste)
        public static bool APOS_ATUALIZAR = false;
        public static Mutex Trava;

        public static string PastaInstalada
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ImpressoraPedeaki"); }
        }
        public static string ExeInstalado { get { return Path.Combine(PastaInstalada, "ImpressoraPedeaki.exe"); } }

        [STAThread]
        static void Main(string[] args)
        {
            foreach (string a in args)
            {
                if (a.StartsWith("--porta=")) { int p; if (int.TryParse(a.Substring(8), out p)) PORTA = p; }
                else if (a == "--teste") TESTE = true;
                else if (a.StartsWith("--pasta=")) PASTA_TESTE = a.Substring(8);
                else if (a == "--apos-atualizar") APOS_ATUALIZAR = true;
            }

            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += delegate(object s, ThreadExceptionEventArgs e) { Log.Escrever("Erro na tela: " + e.Exception.Message); };
            AppDomain.CurrentDomain.UnhandledException += delegate(object s, UnhandledExceptionEventArgs e)
            {
                Log.Escrever("ERRO GRAVE: " + e.ExceptionObject);
                Reerguer();
            };

            // 1a vez fora da pasta propria (Downloads, pendrive...): instala e abre de la.
            if (!TESTE && !APOS_ATUALIZAR && Instalacao.PrecisaInstalar() && Instalacao.Instalar()) return;

            bool novo;
            Trava = new Mutex(false, "Global\\ImpressoraPedeaki_" + PORTA);
            try { novo = Trava.WaitOne(APOS_ATUALIZAR ? 15000 : 0, false); }
            catch (AbandonedMutexException) { novo = true; }
            if (!novo)
            {
                if (!APOS_ATUALIZAR)
                    MessageBox.Show("A Impressora Pede Aki ja esta aberta (veja o icone perto do relogio).",
                        "Impressora Pede Aki", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Bandeja());
            GC.KeepAlive(Trava);
        }

        // Caiu por um erro que nao deu para segurar: abre de novo (no maximo 3 vezes por hora).
        static void Reerguer()
        {
            try
            {
                if (TESTE) return;
                string marca = Path.Combine(Log.Pasta, "reergueu.txt");
                List<string> horas = new List<string>();
                if (File.Exists(marca))
                    foreach (string l in File.ReadAllLines(marca))
                    {
                        long t;
                        if (long.TryParse(l, out t) && DateTime.Now.Ticks - t < TimeSpan.TicksPerHour) horas.Add(l);
                    }
                if (horas.Count >= 3) return;
                horas.Add(DateTime.Now.Ticks.ToString());
                File.WriteAllLines(marca, horas.ToArray());
                try { Trava.ReleaseMutex(); } catch { }
                Process.Start(Application.ExecutablePath, "--apos-atualizar");
                Environment.Exit(1);
            }
            catch { }
        }
    }

    // ------------------------------------------------------------------ Registro
    static class Log
    {
        static readonly object trava = new object();
        public static string Pasta
        {
            get
            {
                string p = Programa.PASTA_TESTE != null ? Programa.PASTA_TESTE
                    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "ImpressoraPedeaki");
                if (!Directory.Exists(p)) Directory.CreateDirectory(p);
                return p;
            }
        }
        public static string Arquivo { get { return Path.Combine(Pasta, "log.txt"); } }

        public static void Escrever(string msg)
        {
            try
            {
                lock (trava)
                {
                    FileInfo fi = new FileInfo(Arquivo);
                    if (fi.Exists && fi.Length > 1024 * 1024)
                    {
                        string velho = Path.Combine(Pasta, "log.anterior.txt");
                        if (File.Exists(velho)) File.Delete(velho);
                        File.Move(Arquivo, velho);
                    }
                    File.AppendAllText(Arquivo, DateTime.Now.ToString("dd/MM HH:mm:ss") + "  " + msg + Environment.NewLine, Encoding.UTF8);
                }
            }
            catch { }
        }

        public static string[] Ultimas(int n)
        {
            try
            {
                lock (trava)
                {
                    if (!File.Exists(Arquivo)) return new string[0];
                    string[] todas = File.ReadAllLines(Arquivo, Encoding.UTF8);
                    if (todas.Length <= n) return todas;
                    string[] r = new string[n];
                    Array.Copy(todas, todas.Length - n, r, 0, n);
                    return r;
                }
            }
            catch { return new string[0]; }
        }
    }

    // ------------------------------------------------------------------ Instalacao (copiar para pasta propria)
    static class Instalacao
    {
        const string CHAVE_RUN = @"Software\Microsoft\Windows\CurrentVersion\Run";
        const string NOME_RUN = "ImpressoraPedeaki";

        public static bool PrecisaInstalar()
        {
            return !string.Equals(Application.ExecutablePath, Programa.ExeInstalado, StringComparison.OrdinalIgnoreCase);
        }

        public static bool Instalar()
        {
            try
            {
                // se ja tem uma aberta, pede para fechar (rota so aceita pedido local, sem pagina)
                try
                {
                    HttpWebRequest r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Programa.PORTA + "/encerrar");
                    r.Method = "POST"; r.ContentLength = 0; r.Timeout = 3000; r.Proxy = null;
                    r.GetResponse().Close();
                    Thread.Sleep(2000);
                }
                catch { }
                Directory.CreateDirectory(Programa.PastaInstalada);
                File.Copy(Application.ExecutablePath, Programa.ExeInstalado, true);
                DefinirInicio(true, Programa.ExeInstalado);
                Process.Start(Programa.ExeInstalado);
                MessageBox.Show("Impressora Pede Aki instalada.\n\nEla fica perto do relogio e liga sozinha com o Windows.\nAgora e so voltar ao painel.",
                    "Impressora Pede Aki", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return true;
            }
            catch (Exception e)
            {
                Log.Escrever("Nao consegui instalar, vou rodar de onde estou: " + e.Message);
                return false;
            }
        }

        public static bool IniciaComWindows()
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(CHAVE_RUN))
                    return k != null && k.GetValue(NOME_RUN) != null;
            }
            catch { return false; }
        }

        public static void DefinirInicio(bool ligar, string exe)
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.CreateSubKey(CHAVE_RUN))
                {
                    if (ligar) k.SetValue(NOME_RUN, "\"" + exe + "\"");
                    else if (k.GetValue(NOME_RUN) != null) k.DeleteValue(NOME_RUN);
                }
            }
            catch (Exception e) { Log.Escrever("Nao consegui mudar o iniciar com o Windows: " + e.Message); }
        }
    }

    // ------------------------------------------------------------------ Configuracao (muda pelo painel)
    static class Config
    {
        static readonly object trava = new object();
        static string Arquivo { get { return Path.Combine(Log.Pasta, "config.ini"); } }

        public static List<string[]> Ler()
        {
            List<string[]> l = new List<string[]>();
            try
            {
                lock (trava)
                {
                    if (!File.Exists(Arquivo)) return l;
                    foreach (string linha in File.ReadAllLines(Arquivo, Encoding.UTF8))
                    {
                        int eq = linha.IndexOf('=');
                        if (linha.StartsWith("#") || eq <= 0) continue;
                        l.Add(new string[] { linha.Substring(0, eq).Trim(), linha.Substring(eq + 1).Trim() });
                    }
                }
            }
            catch (Exception e) { Log.Escrever("Erro lendo config.ini: " + e.Message); }
            return l;
        }

        public static string Valor(string chave, string padrao)
        {
            foreach (string[] kv in Ler()) if (string.Equals(kv[0], chave, StringComparison.OrdinalIgnoreCase)) return kv[1];
            return padrao;
        }

        public static void Gravar(string chave, string valor)
        {
            lock (trava)
            {
                List<string> linhas = new List<string>();
                foreach (string[] kv in Ler()) if (!string.Equals(kv[0], chave, StringComparison.OrdinalIgnoreCase)) linhas.Add(kv[0] + "=" + kv[1]);
                linhas.Add(chave + "=" + (valor ?? "").Replace("\r", " ").Replace("\n", " "));
                File.WriteAllLines(Arquivo, linhas.ToArray(), Encoding.UTF8);
            }
        }

        // conferir se o cupom saiu da fila do Windows (desligavel pelo painel se algum driver se comportar mal)
        public static bool Confirmar { get { return Valor("confirmar", "sim") != "nao"; } }
        public static int EsperaSegundos
        {
            get { int s; return int.TryParse(Valor("espera", "20"), out s) && s >= 5 && s <= 40 ? s : 20; }
        }

        public static bool OrigemPermitida(string origem)
        {
            if (origem == null) return true; // programa local (sem pagina); navegador sempre manda Origin em POST
            string o = origem.Trim().TrimEnd('/').ToLowerInvariant();
            if (o == "https://pedeaki.tecx.pro") return true;
            if (o.StartsWith("https://") && o.EndsWith(".pedeaki.tecx.pro")) return true;
            if (o == "http://localhost:5173" || o == "http://localhost:4173") return true;
            foreach (string[] kv in Ler()) if (kv[0] == "origem" && kv[1].TrimEnd('/').ToLowerInvariant() == o) return true;
            return false;
        }
    }

    // ------------------------------------------------------------------ Cupons ja impressos (nao repetir)
    static class Trabalhos
    {
        static readonly object trava = new object();
        static List<string> ids;
        static string Arquivo { get { return Path.Combine(Log.Pasta, "impressos.txt"); } }

        static void Carregar()
        {
            if (ids != null) return;
            ids = new List<string>();
            try { if (File.Exists(Arquivo)) ids.AddRange(File.ReadAllLines(Arquivo)); }
            catch { }
        }

        public static bool JaSaiu(string id)
        {
            lock (trava) { Carregar(); return ids.Contains(id); }
        }

        public static void Marcar(string id)
        {
            lock (trava)
            {
                Carregar();
                ids.Add(id);
                if (ids.Count > 400) ids.RemoveRange(0, ids.Count - 400);
                try { File.WriteAllLines(Arquivo, ids.ToArray()); }
                catch { }
            }
        }
    }

    // ------------------------------------------------------------------ Icone na bandeja
    class Bandeja : ApplicationContext
    {
        NotifyIcon icone;
        public Servidor Servidor;
        ToolStripMenuItem itemStatus, itemIniciar;
        System.Windows.Forms.Timer vigia;
        Control tela = new Control();
        bool avisouPorta = false;

        public Bandeja()
        {
            IntPtr forcar = tela.Handle; // para poder chamar a thread da tela de qualquer lugar
            GC.KeepAlive(forcar);
            Icon ic = null;
            try { ic = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            icone = new NotifyIcon();
            icone.Icon = ic ?? SystemIcons.Application;
            icone.Text = "Impressora Pede Aki";
            icone.Visible = true;

            ContextMenuStrip menu = new ContextMenuStrip();
            itemStatus = new ToolStripMenuItem("Iniciando...");
            itemStatus.Enabled = false;
            menu.Items.Add(itemStatus);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Abrir o Pede Aki", null, delegate { Abrir("https://pedeaki.tecx.pro"); });
            menu.Items.Add("Imprimir teste (impressora padrao)", null, delegate { Teste(); });
            menu.Items.Add("Ver impressoras", null, delegate { MostrarImpressoras(); });
            menu.Items.Add("Ver registro (log)", null, delegate { if (!File.Exists(Log.Arquivo)) Log.Escrever("(registro criado)"); Abrir(Log.Arquivo); });
            itemIniciar = new ToolStripMenuItem("Iniciar com o Windows", null, delegate
            {
                bool ligar = !Instalacao.IniciaComWindows();
                Config.Gravar("iniciar", ligar ? "sim" : "nao");
                Instalacao.DefinirInicio(ligar, Application.ExecutablePath);
                itemIniciar.Checked = Instalacao.IniciaComWindows();
            });
            menu.Items.Add(itemIniciar);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Sair", null, delegate
            {
                if (MessageBox.Show("Fechar a Impressora Pede Aki?\n\nOs pedidos NAO vao imprimir ate abrir de novo.",
                    "Impressora Pede Aki", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes) Sair();
            });
            icone.ContextMenuStrip = menu;
            icone.DoubleClick += delegate { MostrarImpressoras(); };

            try { File.Delete(Application.ExecutablePath + ".old"); } catch { }

            Servidor = new Servidor(this);
            Vigiar();
            if (Servidor.Ligado)
            {
                if (!Programa.APOS_ATUALIZAR) icone.ShowBalloonTip(4000, "Impressora Pede Aki", "Pronta para imprimir os pedidos do painel.", ToolTipIcon.Info);
                Log.Escrever("Ligada na porta " + Programa.PORTA + " (versao " + Programa.VERSAO + ", " + Programa.VARIANTE + ")");
            }

            // o vigia do vigia: religa a porta se ela cair e conserta o iniciar com o Windows
            vigia = new System.Windows.Forms.Timer();
            vigia.Interval = 10000;
            vigia.Tick += delegate { Vigiar(); };
            vigia.Start();
        }

        void Vigiar()
        {
            try
            {
                if (!Servidor.Ligado)
                {
                    string erro = Servidor.Iniciar(Programa.PORTA);
                    if (erro != null && !avisouPorta)
                    {
                        avisouPorta = true;
                        icone.ShowBalloonTip(15000, "Impressora Pede Aki",
                            "A porta " + Programa.PORTA + " esta em uso por outro programa de impressao. Feche-o; eu ligo sozinha.", ToolTipIcon.Warning);
                        Log.Escrever("Porta ocupada: " + erro);
                    }
                    if (erro == null) avisouPorta = false;
                }
                AtualizarStatus();
                if (!Programa.TESTE && Config.Valor("iniciar", "sim") != "nao")
                    Instalacao.DefinirInicio(true, Application.ExecutablePath);
                itemIniciar.Checked = Instalacao.IniciaComWindows();
            }
            catch (Exception e) { Log.Escrever("Erro no vigia: " + e.Message); }
        }

        public void AtualizarStatus()
        {
            Executar(delegate
            {
                itemStatus.Text = Servidor.Ligado ? "Ligada - " + Servidor.Impressos + " cupom(ns) impresso(s)" : "PARADA - porta " + Programa.PORTA + " ocupada";
                icone.Text = Servidor.Ligado ? "Impressora Pede Aki" : "Impressora Pede Aki - PARADA";
            });
        }

        public void Executar(MethodInvoker acao)
        {
            try { if (tela.InvokeRequired) tela.BeginInvoke(acao); else acao(); }
            catch (Exception e) { Log.Escrever("Erro: " + e.Message); }
        }

        static void Abrir(string alvo)
        {
            try { Process.Start(alvo); } catch (Exception e) { Log.Escrever("Nao abri " + alvo + ": " + e.Message); }
        }

        void Teste()
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    string nome = Impressoras.PadraoOuPrimeira();
                    Impressoras.Imprimir(nome, Impressoras.CupomDeTeste(nome));
                    Executar(delegate { MessageBox.Show("Teste enviado para: " + nome, "Impressora Pede Aki"); });
                }
                catch (Exception e)
                {
                    string m = e.Message;
                    Executar(delegate { MessageBox.Show("Falhou: " + m, "Impressora Pede Aki", MessageBoxButtons.OK, MessageBoxIcon.Error); });
                }
            });
        }

        void MostrarImpressoras()
        {
            StringBuilder sb = new StringBuilder();
            foreach (Impressora i in Impressoras.Listar()) sb.AppendLine((i.IsDefault ? "* " : "- ") + i.Name);
            if (sb.Length == 0) sb.AppendLine("(nenhuma)");
            sb.AppendLine();
            sb.AppendLine("No painel: Configuracoes > Impressoras, escolha pelo nome.");
            MessageBox.Show(sb.ToString(), "Impressoras deste computador");
        }

        public void Sair()
        {
            vigia.Stop();
            Servidor.Parar();
            icone.Visible = false;
            Log.Escrever("Fechada");
            ExitThread();
        }

        // Troca o proprio programa pelo novo (ja conferido). Se o novo nao responder, volta o antigo.
        public void Trocar(string novoExe, string versaoNova)
        {
            string atual = Application.ExecutablePath;
            string velho = atual + ".old";
            Executar(delegate
            {
                vigia.Stop();
                Servidor.Parar();
                bool deuCerto = false;
                Process p = null;
                try
                {
                    if (File.Exists(velho)) File.Delete(velho);
                    File.Move(atual, velho);
                    File.Move(novoExe, atual);
                    try { Programa.Trava.ReleaseMutex(); } catch { }
                    string args = "--apos-atualizar";
                    if (Programa.TESTE) args += " --teste --porta=" + Programa.PORTA + " \"--pasta=" + Log.Pasta + "\"";
                    p = Process.Start(atual, args);
                    DateTime fim = DateTime.Now.AddSeconds(30);
                    while (DateTime.Now < fim && !deuCerto)
                    {
                        Thread.Sleep(1000);
                        try
                        {
                            HttpWebRequest r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Programa.PORTA + "/health");
                            r.Timeout = 2000; r.Proxy = null;
                            using (WebResponse resp = r.GetResponse())
                            using (StreamReader sr = new StreamReader(resp.GetResponseStream()))
                                deuCerto = sr.ReadToEnd().IndexOf("\"version\":\"" + versaoNova + "\"") >= 0;
                        }
                        catch { }
                    }
                }
                catch (Exception e) { Log.Escrever("Erro trocando de versao: " + e.Message); }

                if (deuCerto)
                {
                    Log.Escrever("Atualizada para " + versaoNova);
                    icone.Visible = false;
                    ExitThread();
                    return;
                }
                Log.Escrever("A versao " + versaoNova + " nao respondeu; voltando para " + Programa.VERSAO);
                try { if (p != null && !p.HasExited) { p.Kill(); p.WaitForExit(5000); } } catch { }
                try
                {
                    if (File.Exists(velho))
                    {
                        if (File.Exists(atual)) File.Delete(atual);
                        File.Move(velho, atual);
                    }
                }
                catch (Exception e) { Log.Escrever("Erro voltando a versao anterior: " + e.Message); }
                try { Programa.Trava.WaitOne(5000, false); } catch { }
                vigia.Start();
                Vigiar();
            });
        }
    }

    // ------------------------------------------------------------------ Impressoras
    class Impressora
    {
        public string Name;
        public bool IsDefault;
        public string Endereco; // null = impressora do Windows; "tcp:..." ou "COMx"
        public bool Desligada;
    }

    static class Impressoras
    {
        public static readonly Encoding Latin1 = Encoding.GetEncoding(28591);
        static readonly Dictionary<string, object> travas = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);

        // uma fila por impressora: a cozinha travada nao segura o balcao
        public static object TravaDe(string nome)
        {
            lock (travas)
            {
                object o;
                if (!travas.TryGetValue(nome, out o)) { o = new object(); travas[nome] = o; }
                return o;
            }
        }

        static string ArquivoExtras { get { return Path.Combine(Log.Pasta, "impressoras.txt"); } }

        public static string TextoExtras()
        {
            try { return File.Exists(ArquivoExtras) ? File.ReadAllText(ArquivoExtras, Encoding.UTF8) : ""; }
            catch { return ""; }
        }

        public static void GravarExtras(string texto)
        {
            foreach (string linha in texto.Replace("\r", "").Split('\n'))
            {
                string l = linha.Trim();
                if (l.Length == 0 || l.StartsWith("#")) continue;
                int eq = l.IndexOf('=');
                string end = eq > 0 ? l.Substring(eq + 1).Trim() : "";
                if (eq <= 0 || !EnderecoValido(end)) throw new Exception("linha invalida: " + l + " (use Nome = tcp:192.168.0.50 ou Nome = COM5)");
            }
            File.WriteAllText(ArquivoExtras, texto, Encoding.UTF8);
        }

        static bool EnderecoValido(string e)
        {
            if (e.StartsWith("tcp:", StringComparison.OrdinalIgnoreCase)) return e.Length > 4;
            if (Programa.TESTE && e.StartsWith("arquivo:", StringComparison.OrdinalIgnoreCase)) return true;
            if (!e.StartsWith("COM", StringComparison.OrdinalIgnoreCase)) return false;
            string[] p = e.Substring(3).Split(':');
            int n;
            return int.TryParse(p[0], out n);
        }

        static Dictionary<string, string> LerExtras()
        {
            Dictionary<string, string> d = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (string linha in TextoExtras().Replace("\r", "").Split('\n'))
            {
                string l = linha.Trim();
                int eq = l.IndexOf('=');
                if (l.Length == 0 || l.StartsWith("#") || eq <= 0) continue;
                string nome = l.Substring(0, eq).Trim();
                string end = l.Substring(eq + 1).Trim();
                if (nome.Length > 0 && end.Length > 0) d[nome] = end;
            }
            return d;
        }

        public static List<Impressora> Listar()
        {
            List<Impressora> lista = new List<Impressora>();
            string padrao = "";
            try { padrao = new PrinterSettings().PrinterName; } catch { }
            try
            {
                foreach (string nome in PrinterSettings.InstalledPrinters)
                {
                    Impressora i = new Impressora();
                    i.Name = nome;
                    i.IsDefault = string.Equals(nome, padrao, StringComparison.OrdinalIgnoreCase);
                    i.Desligada = Spooler.Desligada(nome);
                    lista.Add(i);
                }
            }
            catch (Exception e) { Log.Escrever("Erro listando impressoras: " + e.Message); }
            foreach (KeyValuePair<string, string> kv in LerExtras())
            {
                Impressora i = new Impressora();
                i.Name = kv.Key; i.Endereco = kv.Value;
                lista.Add(i);
            }
            return lista;
        }

        public static string PadraoOuPrimeira()
        {
            List<Impressora> l = Listar();
            foreach (Impressora i in l) if (i.IsDefault) return i.Name;
            return l.Count > 0 ? l[0].Name : "";
        }

        // devolve o nome como o computador conhece, ou null
        public static string Achar(string nome)
        {
            foreach (Impressora i in Listar()) if (string.Equals(i.Name, nome, StringComparison.OrdinalIgnoreCase)) return i.Name;
            if (nome.StartsWith("tcp:", StringComparison.OrdinalIgnoreCase) && EnderecoValido(nome)) return nome;
            if (nome.StartsWith("COM", StringComparison.OrdinalIgnoreCase) && EnderecoValido(nome)) return nome;
            return null;
        }

        public static byte[] CupomDeTeste(string nome)
        {
            return Latin1.GetBytes("\x1b@" + "IMPRESSORA PEDE AKI " + Programa.VERSAO + "\n" +
                "------------------------------\n" +
                "Teste de impressao OK\n" +
                DateTime.Now.ToString("dd/MM/yyyy HH:mm:ss") + "\n" +
                "Impressora: " + nome + "\n" +
                "------------------------------\n\n\n\n\n" + "\x1dV\x42\x00");
        }

        public static void Imprimir(string nome, byte[] dados)
        {
            string endereco = null;
            Dictionary<string, string> extras = LerExtras();
            if (extras.ContainsKey(nome)) endereco = extras[nome];
            else if (nome.StartsWith("tcp:", StringComparison.OrdinalIgnoreCase) ||
                     (nome.StartsWith("COM", StringComparison.OrdinalIgnoreCase) && EnderecoValido(nome))) endereco = nome;

            if (endereco == null) { Spooler.Enviar(nome, dados); return; }

            if (endereco.StartsWith("tcp:", StringComparison.OrdinalIgnoreCase))
            {
                string resto = endereco.Substring(4).Trim();
                string host = resto; int porta = 9100;
                int dp = resto.LastIndexOf(':');
                if (dp > 0) { host = resto.Substring(0, dp); int.TryParse(resto.Substring(dp + 1), out porta); }
                using (TcpClient c = new TcpClient())
                {
                    IAsyncResult ar = c.BeginConnect(host, porta, null, null);
                    if (!ar.AsyncWaitHandle.WaitOne(5000, false)) throw new Exception("impressora de rede " + host + " nao respondeu (ligada? mesmo Wi-Fi?)");
                    c.EndConnect(ar);
                    NetworkStream s = c.GetStream();
                    s.WriteTimeout = 15000;
                    s.Write(dados, 0, dados.Length);
                    s.Flush();
                    Thread.Sleep(300);
                }
                return;
            }

            if (endereco.StartsWith("COM", StringComparison.OrdinalIgnoreCase))
            {
                string porta = endereco; int baud = 9600;
                int dp = endereco.IndexOf(':');
                if (dp > 0) { porta = endereco.Substring(0, dp); int.TryParse(endereco.Substring(dp + 1), out baud); }
                using (SerialPort sp = new SerialPort(porta, baud))
                {
                    sp.WriteTimeout = 15000;
                    sp.Open();
                    sp.Write(dados, 0, dados.Length);
                    Thread.Sleep(Math.Min(4000, 500 + dados.Length / 4)); // tempo do Bluetooth despejar
                    sp.Close();
                }
                return;
            }

            if (Programa.TESTE && endereco.StartsWith("arquivo:", StringComparison.OrdinalIgnoreCase))
            {
                using (FileStream f = new FileStream(endereco.Substring(8), FileMode.Append)) f.Write(dados, 0, dados.Length);
                return;
            }

            throw new Exception("endereco de impressora desconhecido: " + endereco);
        }
    }

    // ------------------------------------------------------------------ Fila do Windows (RAW) com confirmacao
    static class Spooler
    {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        class DOCINFOW
        {
            [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
            [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
            [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct SYSTEMTIME { public short a, b, c, d, e, f, g, h; }

        [StructLayout(LayoutKind.Sequential)]
        struct JOB_INFO_1
        {
            public int JobId;
            public IntPtr pPrinterName, pMachineName, pUserName, pDocument, pDatatype, pStatus;
            public int Status, Priority, Position, TotalPages, PagesPrinted;
            public SYSTEMTIME Submitted;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct PRINTER_INFO_4 { public IntPtr pPrinterName, pServerName; public int Attributes; }

        [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
        [DllImport("winspool.drv", SetLastError = true)]
        static extern bool ClosePrinter(IntPtr hPrinter);
        [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern int StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOW di);
        [DllImport("winspool.drv", SetLastError = true)]
        static extern bool EndDocPrinter(IntPtr hPrinter);
        [DllImport("winspool.drv", SetLastError = true)]
        static extern bool StartPagePrinter(IntPtr hPrinter);
        [DllImport("winspool.drv", SetLastError = true)]
        static extern bool EndPagePrinter(IntPtr hPrinter);
        [DllImport("winspool.drv", SetLastError = true)]
        static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);
        [DllImport("winspool.drv", EntryPoint = "GetJobW", SetLastError = true)]
        static extern bool GetJob(IntPtr hPrinter, int jobId, int level, IntPtr pJob, int cbBuf, out int needed);
        [DllImport("winspool.drv", EntryPoint = "SetJobW", SetLastError = true)]
        static extern bool SetJob(IntPtr hPrinter, int jobId, int level, IntPtr pJob, int command);
        [DllImport("winspool.drv", EntryPoint = "EnumJobsW", SetLastError = true)]
        static extern bool EnumJobs(IntPtr hPrinter, int first, int count, int level, IntPtr pJob, int cbBuf, out int needed, out int returned);
        [DllImport("winspool.drv", EntryPoint = "GetPrinterW", SetLastError = true)]
        static extern bool GetPrinter(IntPtr hPrinter, int level, IntPtr pPrinter, int cbBuf, out int needed);

        const int JOB_ERRO = 0x2, JOB_OFFLINE = 0x20, JOB_SEMPAPEL = 0x40, JOB_SAIU = 0x80, JOB_BLOQUEADO = 0x200, JOB_INTERVENCAO = 0x400, JOB_COMPLETO = 0x1000, JOB_PAUSADO = 0x1;
        const int JOB_APAGAR = 5;
        const string NOME_DOC = "Pedido Pede Aki";

        // impressora marcada como "usar offline" ou que o driver diz estar desligada
        public static bool Desligada(string impressora)
        {
            IntPtr h;
            if (!OpenPrinter(impressora, out h, IntPtr.Zero)) return false;
            try
            {
                int precisa;
                GetPrinter(h, 4, IntPtr.Zero, 0, out precisa);
                if (precisa > 0)
                {
                    IntPtr b = Marshal.AllocHGlobal(precisa);
                    try
                    {
                        if (GetPrinter(h, 4, b, precisa, out precisa))
                        {
                            PRINTER_INFO_4 info = (PRINTER_INFO_4)Marshal.PtrToStructure(b, typeof(PRINTER_INFO_4));
                            if ((info.Attributes & 0x400) != 0) return true;
                        }
                    }
                    finally { Marshal.FreeHGlobal(b); }
                }
                GetPrinter(h, 6, IntPtr.Zero, 0, out precisa);
                if (precisa > 0)
                {
                    IntPtr b = Marshal.AllocHGlobal(precisa);
                    try
                    {
                        if (GetPrinter(h, 6, b, precisa, out precisa))
                        {
                            int st = Marshal.ReadInt32(b);
                            if ((st & (0x80 | 0x10 | 0x1000)) != 0) return true; // offline, sem papel, indisponivel
                        }
                    }
                    finally { Marshal.FreeHGlobal(b); }
                }
                return false;
            }
            catch { return false; }
            finally { ClosePrinter(h); }
        }

        public static void Enviar(string impressora, byte[] dados)
        {
            IntPtr h;
            if (!OpenPrinter(impressora, out h, IntPtr.Zero))
                throw new Exception("impressora '" + impressora + "' nao encontrada no Windows (erro " + Marshal.GetLastWin32Error() + ")");
            try
            {
                if (Config.Confirmar && Desligada(impressora)) throw new Exception("impressora '" + impressora + "' esta desligada, sem papel ou marcada como offline");
                int job = Escrever(h, dados);
                if (Config.Confirmar) EsperarSair(h, job, impressora);
            }
            finally { ClosePrinter(h); }
        }

        static int Escrever(IntPtr h, byte[] dados)
        {
            DOCINFOW di = new DOCINFOW();
            di.pDocName = NOME_DOC;
            di.pDataType = "RAW";
            int job = StartDocPrinter(h, 1, di);
            if (job <= 0) throw new Exception("o Windows recusou o cupom (StartDoc, erro " + Marshal.GetLastWin32Error() + ")");
            IntPtr buf = IntPtr.Zero;
            try
            {
                if (!StartPagePrinter(h)) throw new Exception("StartPage falhou (erro " + Marshal.GetLastWin32Error() + ")");
                buf = Marshal.AllocCoTaskMem(dados.Length);
                Marshal.Copy(dados, 0, buf, dados.Length);
                int escritos;
                bool ok = WritePrinter(h, buf, dados.Length, out escritos);
                EndPagePrinter(h);
                if (!ok || escritos != dados.Length) throw new Exception("falha ao enviar para a impressora (erro " + Marshal.GetLastWin32Error() + ")");
            }
            finally
            {
                if (buf != IntPtr.Zero) Marshal.FreeCoTaskMem(buf);
                EndDocPrinter(h);
            }
            return job;
        }

        // O Windows aceitar o cupom nao quer dizer que ele saiu: acompanha a fila. Se travar,
        // APAGA o cupom (senao sairia horas depois, em dobro com a nova tentativa) e avisa o painel.
        static void EsperarSair(IntPtr h, int job, string impressora)
        {
            DateTime inicio = DateTime.Now;
            DateTime fim = inicio.AddSeconds(Config.EsperaSegundos);
            DateTime? comErroDesde = null;
            int status = 0;
            while (DateTime.Now < fim)
            {
                if (!Ler(h, job, out status)) return; // saiu da fila
                if ((status & (JOB_SAIU | JOB_COMPLETO)) != 0) return;
                if ((status & (JOB_ERRO | JOB_OFFLINE | JOB_SEMPAPEL | JOB_BLOQUEADO | JOB_INTERVENCAO | JOB_PAUSADO)) != 0)
                {
                    if (comErroDesde == null) comErroDesde = DateTime.Now;
                    else if ((DateTime.Now - comErroDesde.Value).TotalSeconds >= 6) break;
                }
                else comErroDesde = null;
                Thread.Sleep(250);
            }
            if (!Ler(h, job, out status)) return;
            SetJob(h, job, 0, IntPtr.Zero, JOB_APAGAR);
            string motivo = (status & JOB_SEMPAPEL) != 0 ? "sem papel" : (status & JOB_OFFLINE) != 0 ? "desligada ou offline"
                : (status & JOB_PAUSADO) != 0 ? "pausada no Windows" : "nao puxou o cupom (ligada? cabo? papel?)";
            throw new Exception("impressora '" + impressora + "' " + motivo);
        }

        static bool Ler(IntPtr h, int job, out int status)
        {
            status = 0;
            int precisa;
            GetJob(h, job, 1, IntPtr.Zero, 0, out precisa);
            if (precisa <= 0) return false;
            IntPtr b = Marshal.AllocHGlobal(precisa);
            try
            {
                if (!GetJob(h, job, 1, b, precisa, out precisa)) return false;
                JOB_INFO_1 info = (JOB_INFO_1)Marshal.PtrToStructure(b, typeof(JOB_INFO_1));
                status = info.Status;
                return true;
            }
            finally { Marshal.FreeHGlobal(b); }
        }

        // apaga da fila do Windows so os cupons do Pede Aki
        public static int LimparFila(string impressora)
        {
            IntPtr h;
            if (!OpenPrinter(impressora, out h, IntPtr.Zero)) throw new Exception("impressora '" + impressora + "' nao encontrada");
            try
            {
                int precisa, quantos, apagados = 0;
                EnumJobs(h, 0, 200, 1, IntPtr.Zero, 0, out precisa, out quantos);
                if (precisa <= 0) return 0;
                IntPtr b = Marshal.AllocHGlobal(precisa);
                try
                {
                    if (!EnumJobs(h, 0, 200, 1, b, precisa, out precisa, out quantos)) return 0;
                    int tam = Marshal.SizeOf(typeof(JOB_INFO_1));
                    for (int i = 0; i < quantos; i++)
                    {
                        JOB_INFO_1 info = (JOB_INFO_1)Marshal.PtrToStructure(new IntPtr(b.ToInt64() + i * tam), typeof(JOB_INFO_1));
                        if (Marshal.PtrToStringUni(info.pDocument) == NOME_DOC && SetJob(h, info.JobId, 0, IntPtr.Zero, JOB_APAGAR)) apagados++;
                    }
                }
                finally { Marshal.FreeHGlobal(b); }
                return apagados;
            }
            finally { ClosePrinter(h); }
        }
    }

    // ------------------------------------------------------------------ Servidor HTTP minimo
    // TcpListener (e nao HttpListener) para NAO precisar de administrador.
    class Servidor
    {
        TcpListener ouvinte;
        Thread thread;
        volatile bool rodando;
        public int Impressos;
        readonly Bandeja bandeja;
        readonly List<string> erros = new List<string>();

        public Servidor(Bandeja b) { bandeja = b; }

        public bool Ligado { get { return rodando && thread != null && thread.IsAlive; } }

        public string Iniciar(int porta)
        {
            try
            {
                Parar();
                ouvinte = new TcpListener(IPAddress.Loopback, porta);
                ouvinte.Start();
            }
            catch (Exception e) { return e.Message; }
            rodando = true;
            thread = new Thread(Laco);
            thread.IsBackground = true;
            thread.Start(ouvinte);
            return null;
        }

        public void Parar()
        {
            rodando = false;
            try { if (ouvinte != null) ouvinte.Stop(); } catch { }
        }

        void Laco(object o)
        {
            TcpListener meu = (TcpListener)o;
            int falhas = 0;
            while (rodando && meu == ouvinte)
            {
                try
                {
                    TcpClient c = meu.AcceptTcpClient();
                    falhas = 0;
                    ThreadPool.QueueUserWorkItem(delegate(object x) { Atender((TcpClient)x); }, c);
                }
                catch (Exception e)
                {
                    if (!rodando || meu != ouvinte) return;
                    Thread.Sleep(500);
                    if (++falhas > 10) { Log.Escrever("A porta caiu: " + e.Message); rodando = false; return; } // o vigia religa
                }
            }
        }

        class Pedido
        {
            public string Metodo, Caminho, Origem, Host;
            public byte[] Corpo;
        }

        void Atender(TcpClient cliente)
        {
            using (cliente)
            {
                try
                {
                    cliente.ReceiveTimeout = 15000;
                    cliente.SendTimeout = 15000;
                    NetworkStream ns = cliente.GetStream();
                    Pedido p = Ler(ns);
                    if (p == null) return;

                    string host = (p.Host ?? "").ToLowerInvariant();
                    if (host != "127.0.0.1:" + Programa.PORTA && host != "localhost:" + Programa.PORTA)
                    { Responder(ns, null, 403, Erro("host", "endereco nao aceito")); return; }
                    if (!Config.OrigemPermitida(p.Origem))
                    { Log.Escrever("Recusado pedido da pagina " + p.Origem); Responder(ns, null, 403, Erro("origem", "pagina nao autorizada")); return; }

                    if (p.Metodo == "OPTIONS") { Responder(ns, p.Origem, 204, ""); return; }

                    string corpoResposta;
                    int codigo = 200;
                    try { corpoResposta = Rota(p, out codigo); }
                    catch (Falha f) { codigo = f.Codigo; corpoResposta = Erro(f.Tipo, f.Message); }
                    catch (Exception e) { codigo = 500; Log.Escrever("Erro em " + p.Caminho + ": " + e.Message); corpoResposta = Erro("falha", e.Message); }
                    Responder(ns, p.Origem, codigo, corpoResposta);

                    if (p.Caminho == "/encerrar" && codigo == 200) bandeja.Executar(delegate { bandeja.Sair(); });
                    if (p.Caminho == "/atualizar" && codigo == 200) AplicarAtualizacao();
                }
                catch (Exception e) { Log.Escrever("Erro atendendo pedido: " + e.Message); }
            }
        }

        class Falha : Exception
        {
            public int Codigo; public string Tipo;
            public Falha(int codigo, string tipo, string msg) : base(msg) { Codigo = codigo; Tipo = tipo; }
        }

        static string Erro(string tipo, string msg)
        {
            return "{\"status\":\"error\",\"codigo\":" + Json.Texto(tipo) + ",\"message\":" + Json.Texto(msg) + "}";
        }

        const string OK = "{\"status\":\"success\"}";

        string Rota(Pedido p, out int codigo)
        {
            codigo = 200;
            string c = p.Caminho;
            if (p.Metodo == "GET")
            {
                if (c == "/health")
                    return "{\"status\":\"online\",\"agent\":\"impressora-pedeaki\",\"version\":\"" + Programa.VERSAO + "\",\"variante\":\"" + Programa.VARIANTE + "\",\"api\":1}";
                if (c == "/printers") return ListaJson();
                if (c == "/status") return StatusJson();
                if (c == "/extras") return "{\"texto\":" + Json.Texto(Impressoras.TextoExtras()) + "}";
                if (c == "/log") return "{\"linhas\":" + Json.Lista(Log.Ultimas(200)) + "}";
                throw new Falha(404, "rota", "nao existe");
            }
            if (p.Metodo != "POST") throw new Falha(404, "rota", "nao existe");

            if (c == "/encerrar")
            {
                if (p.Origem != null) throw new Falha(403, "origem", "so pelo proprio computador");
                return OK;
            }

            Dictionary<string, string> d = Json.LerObjeto(Encoding.UTF8.GetString(p.Corpo));
            if (c == "/print") return Imprimir(d);
            if (c == "/vincular")
            {
                Config.Gravar("loja_id", Campo(d, "loja_id"));
                Config.Gravar("loja_nome", Campo(d, "loja_nome"));
                return OK;
            }
            if (c == "/config")
            {
                if (d.ContainsKey("confirmar")) Config.Gravar("confirmar", d["confirmar"] == "false" || d["confirmar"] == "nao" ? "nao" : "sim");
                if (d.ContainsKey("espera")) Config.Gravar("espera", d["espera"]);
                return StatusJson();
            }
            if (c == "/extras")
            {
                try { Impressoras.GravarExtras(Campo(d, "texto")); }
                catch (Exception e) { throw new Falha(400, "extras", e.Message); }
                return OK;
            }
            if (c == "/comando") return Comando(d);
            if (c == "/atualizar") return PrepararAtualizacao(d);
            throw new Falha(404, "rota", "nao existe");
        }

        static string Campo(Dictionary<string, string> d, string k)
        {
            return d.ContainsKey(k) && d[k] != null ? d[k] : "";
        }

        static string ListaJson()
        {
            StringBuilder sb = new StringBuilder("[");
            foreach (Impressora i in Impressoras.Listar())
            {
                if (sb.Length > 1) sb.Append(',');
                sb.Append("{\"Name\":").Append(Json.Texto(i.Name)).Append(",\"IsDefault\":").Append(i.IsDefault ? "true" : "false")
                  .Append(",\"Offline\":").Append(i.Desligada ? "true" : "false")
                  .Append(",\"Extra\":").Append(i.Endereco != null ? "true" : "false").Append('}');
            }
            return sb.Append(']').ToString();
        }

        string StatusJson()
        {
            string[] ultimos;
            lock (erros) ultimos = erros.ToArray();
            return "{\"version\":\"" + Programa.VERSAO + "\",\"variante\":\"" + Programa.VARIANTE + "\"" +
                ",\"pc\":" + Json.Texto(Environment.MachineName) +
                ",\"windows\":" + Json.Texto(Environment.OSVersion.Version.ToString()) +
                ",\"loja_id\":" + Json.Texto(Config.Valor("loja_id", "")) +
                ",\"loja_nome\":" + Json.Texto(Config.Valor("loja_nome", "")) +
                ",\"confirmar\":" + (Config.Confirmar ? "true" : "false") +
                ",\"espera\":" + Config.EsperaSegundos +
                ",\"impressos\":" + Impressos +
                ",\"inicia_com_windows\":" + (Instalacao.IniciaComWindows() ? "true" : "false") +
                ",\"erros\":" + Json.Lista(ultimos) +
                ",\"impressoras\":" + ListaJson() + "}";
        }

        void AnotarErro(string msg)
        {
            lock (erros)
            {
                erros.Add(DateTime.Now.ToString("dd/MM HH:mm") + "  " + msg);
                if (erros.Count > 20) erros.RemoveAt(0);
            }
        }

        // {"content": "<texto ESC/POS>" | "content_b64": "<bytes>", "printer_name": "", "job_id": "", "copies": 1}
        string Imprimir(Dictionary<string, string> d)
        {
            byte[] dados;
            if (d.ContainsKey("content_b64")) dados = Convert.FromBase64String(d["content_b64"]);
            else if (d.ContainsKey("content")) dados = Impressoras.Latin1.GetBytes(d["content"]);
            else throw new Falha(400, "sem_conteudo", "sem content");
            if (dados.Length == 0) throw new Falha(400, "sem_conteudo", "cupom vazio");

            string pedida = Campo(d, "printer_name");
            string nome = pedida.Length == 0 ? Impressoras.PadraoOuPrimeira() : Impressoras.Achar(pedida);
            if (string.IsNullOrEmpty(nome))
            {
                string m = pedida.Length == 0 ? "nenhuma impressora neste computador" : "impressora '" + pedida + "' nao existe neste computador";
                AnotarErro(m);
                throw new Falha(500, "impressora_nao_encontrada", m);
            }

            int copias;
            if (!int.TryParse(Campo(d, "copies"), out copias) || copias < 1 || copias > 5) copias = 1;
            string job = Campo(d, "job_id");

            lock (Impressoras.TravaDe(nome))
            {
                if (job.Length > 0 && Trabalhos.JaSaiu(job)) return "{\"status\":\"success\",\"repetido\":true}";
                try
                {
                    for (int n = 0; n < copias; n++) Impressoras.Imprimir(nome, dados);
                }
                catch (Exception e)
                {
                    Log.Escrever("FALHA em '" + nome + "': " + e.Message);
                    AnotarErro(e.Message);
                    throw new Falha(500, "nao_imprimiu", e.Message);
                }
                if (job.Length > 0) Trabalhos.Marcar(job);
            }
            Interlocked.Increment(ref Impressos);
            Log.Escrever("Impresso em '" + nome + "' (" + dados.Length + " bytes)");
            bandeja.AtualizarStatus();
            return "{\"status\":\"success\",\"impressora\":" + Json.Texto(nome) + "}";
        }

        // lista FECHADA de comandos: nada aqui executa programa nem recebe caminho de arquivo
        string Comando(Dictionary<string, string> d)
        {
            string tipo = Campo(d, "tipo");
            string imp = Campo(d, "impressora");
            if (tipo == "teste" || tipo == "limpar_fila")
            {
                string nome = imp.Length == 0 ? Impressoras.PadraoOuPrimeira() : Impressoras.Achar(imp);
                if (string.IsNullOrEmpty(nome)) throw new Falha(500, "impressora_nao_encontrada", "impressora '" + imp + "' nao existe neste computador");
                if (tipo == "limpar_fila") return "{\"status\":\"success\",\"apagados\":" + Spooler.LimparFila(nome) + "}";
                try { lock (Impressoras.TravaDe(nome)) Impressoras.Imprimir(nome, Impressoras.CupomDeTeste(nome)); }
                catch (Exception e) { AnotarErro(e.Message); throw new Falha(500, "nao_imprimiu", e.Message); }
                return "{\"status\":\"success\",\"impressora\":" + Json.Texto(nome) + "}";
            }
            if (tipo == "iniciar_com_windows")
            {
                bool ligar = Campo(d, "ligar") != "false";
                Config.Gravar("iniciar", ligar ? "sim" : "nao");
                if (!Programa.TESTE) Instalacao.DefinirInicio(ligar, Application.ExecutablePath);
                return OK;
            }
            throw new Falha(400, "comando", "comando desconhecido");
        }

        string novoExe, novaVersao;

        // Confere assinatura e versao ANTES de responder; a troca acontece depois da resposta.
        string PrepararAtualizacao(Dictionary<string, string> d)
        {
            byte[] exe = Convert.FromBase64String(Campo(d, "content_b64"));
            byte[] assinatura = Convert.FromBase64String(Campo(d, "assinatura_b64"));
            if (!Assinado(exe, assinatura)) { AnotarErro("atualizacao recusada: assinatura invalida"); throw new Falha(403, "assinatura", "assinatura invalida"); }
            string destino = Path.Combine(Path.GetDirectoryName(Application.ExecutablePath), "novo-" + Programa.PORTA + ".exe");
            File.WriteAllBytes(destino, exe);
            FileVersionInfo v = FileVersionInfo.GetVersionInfo(destino);
            Version nova = new Version(v.FileMajorPart, v.FileMinorPart, v.FileBuildPart);
            if (v.ProductName != "Impressora Pede Aki" || nova <= new Version(Programa.VERSAO))
            {
                File.Delete(destino);
                throw new Falha(409, "versao", "ja estou na versao " + Programa.VERSAO);
            }
            novoExe = destino;
            novaVersao = nova.ToString();
            return "{\"status\":\"success\",\"version\":\"" + novaVersao + "\"}";
        }

        void AplicarAtualizacao()
        {
            string exe = novoExe, v = novaVersao;
            novoExe = null;
            if (exe != null) bandeja.Trocar(exe, v);
        }

        static bool Assinado(byte[] dados, byte[] assinatura)
        {
            try
            {
                CspParameters p = new CspParameters(24); // provedor com SHA-256 (necessario no .NET 3.5)
                using (RSACryptoServiceProvider rsa = new RSACryptoServiceProvider(p))
                {
                    rsa.PersistKeyInCsp = false;
                    rsa.FromXmlString(Programa.CHAVE_PUBLICA);
                    return rsa.VerifyData(dados, CryptoConfig.MapNameToOID("SHA256"), assinatura);
                }
            }
            catch (Exception e) { Log.Escrever("Erro conferindo assinatura: " + e.Message); return false; }
        }

        static Pedido Ler(NetworkStream ns)
        {
            MemoryStream mem = new MemoryStream();
            byte[] buf = new byte[8192];
            int fimCab = -1;
            while (fimCab < 0)
            {
                int n = ns.Read(buf, 0, buf.Length);
                if (n <= 0) return null;
                mem.Write(buf, 0, n);
                if (mem.Length > 64 * 1024 && AcharFim(mem.GetBuffer(), (int)mem.Length) < 0) return null;
                fimCab = AcharFim(mem.GetBuffer(), (int)mem.Length);
            }
            byte[] tudo = mem.ToArray();
            string[] linhas = Encoding.ASCII.GetString(tudo, 0, fimCab).Split(new string[] { "\r\n" }, StringSplitOptions.None);
            string[] primeira = linhas[0].Split(' ');
            if (primeira.Length < 2) return null;
            Pedido p = new Pedido();
            p.Metodo = primeira[0].ToUpperInvariant();
            p.Caminho = primeira[1];
            int q = p.Caminho.IndexOf('?');
            if (q >= 0) p.Caminho = p.Caminho.Substring(0, q);
            int tamanho = 0;
            for (int i = 1; i < linhas.Length; i++)
            {
                int dp = linhas[i].IndexOf(':');
                if (dp <= 0) continue;
                string k = linhas[i].Substring(0, dp).Trim().ToLowerInvariant();
                string v = linhas[i].Substring(dp + 1).Trim();
                if (k == "origin") p.Origem = v;
                else if (k == "host") p.Host = v;
                else if (k == "content-length") int.TryParse(v, out tamanho);
            }
            if (tamanho < 0 || tamanho > 8 * 1024 * 1024) return null;
            MemoryStream c = new MemoryStream();
            c.Write(tudo, fimCab + 4, tudo.Length - fimCab - 4);
            while (c.Length < tamanho)
            {
                int n = ns.Read(buf, 0, buf.Length);
                if (n <= 0) return null; // veio cortado: melhor nao imprimir meio cupom
                c.Write(buf, 0, n);
            }
            p.Corpo = c.ToArray();
            return p;
        }

        static int AcharFim(byte[] b, int len)
        {
            for (int i = 0; i + 3 < len; i++)
                if (b[i] == 13 && b[i + 1] == 10 && b[i + 2] == 13 && b[i + 3] == 10) return i;
            return -1;
        }

        static void Responder(NetworkStream ns, string origem, int codigo, string corpo)
        {
            string texto = codigo == 200 ? "OK" : codigo == 204 ? "No Content" : codigo == 400 ? "Bad Request" : codigo == 403 ? "Forbidden"
                : codigo == 404 ? "Not Found" : codigo == 409 ? "Conflict" : "Internal Server Error";
            byte[] dados = Encoding.UTF8.GetBytes(corpo);
            StringBuilder cab = new StringBuilder();
            cab.Append("HTTP/1.1 ").Append(codigo).Append(' ').Append(texto).Append("\r\n");
            cab.Append("Content-Type: application/json; charset=utf-8\r\n");
            cab.Append("Content-Length: ").Append(dados.Length).Append("\r\n");
            cab.Append("Cache-Control: no-store\r\n");
            if (origem != null && origem.IndexOf('\r') < 0 && origem.IndexOf('\n') < 0)
            {
                cab.Append("Access-Control-Allow-Origin: ").Append(origem).Append("\r\n");
                cab.Append("Vary: Origin\r\n");
                cab.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
                cab.Append("Access-Control-Allow-Headers: Content-Type\r\n");
                cab.Append("Access-Control-Allow-Private-Network: true\r\n");
            }
            cab.Append("Connection: close\r\n\r\n");
            byte[] c = Encoding.ASCII.GetBytes(cab.ToString());
            ns.Write(c, 0, c.Length);
            if (dados.Length > 0) ns.Write(dados, 0, dados.Length);
            ns.Flush();
        }
    }

    // ------------------------------------------------------------------ JSON minimo
    static class Json
    {
        public static string Texto(string s)
        {
            if (s == null) return "null";
            StringBuilder sb = new StringBuilder("\"");
            foreach (char ch in s)
            {
                switch (ch)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (ch < 0x20) sb.Append("\\u").Append(((int)ch).ToString("x4"));
                        else sb.Append(ch);
                        break;
                }
            }
            return sb.Append('"').ToString();
        }

        public static string Lista(string[] itens)
        {
            StringBuilder sb = new StringBuilder("[");
            foreach (string s in itens) { if (sb.Length > 1) sb.Append(','); sb.Append(Texto(s)); }
            return sb.Append(']').ToString();
        }

        // Le {"chave": "texto" | numero | true}. Objetos e listas dentro sao ignorados.
        public static Dictionary<string, string> LerObjeto(string json)
        {
            Dictionary<string, string> d = new Dictionary<string, string>();
            int i = 0;
            Pular(json, ref i);
            if (i >= json.Length || json[i] != '{') return d;
            i++;
            while (i < json.Length)
            {
                Pular(json, ref i);
                if (i >= json.Length || json[i] != '"') break;
                string chave = LerTexto(json, ref i);
                Pular(json, ref i);
                if (i < json.Length && json[i] == ':') i++;
                Pular(json, ref i);
                if (i < json.Length && json[i] == '"') d[chave] = LerTexto(json, ref i);
                else
                {
                    int ini = i;
                    PularValor(json, ref i);
                    string cru = json.Substring(ini, i - ini).Trim();
                    if (cru.Length > 0 && cru != "null" && cru[0] != '{' && cru[0] != '[') d[chave] = cru;
                }
                Pular(json, ref i);
                if (i < json.Length && json[i] == ',') i++;
            }
            return d;
        }

        static void Pular(string s, ref int i) { while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }

        static void PularValor(string s, ref int i)
        {
            int prof = 0;
            while (i < s.Length)
            {
                char c = s[i];
                if (c == '"') { LerTexto(s, ref i); continue; }
                if (c == '{' || c == '[') prof++;
                else if (c == '}' || c == ']') { if (prof == 0) return; prof--; }
                else if (c == ',' && prof == 0) return;
                i++;
            }
        }

        static string LerTexto(string s, ref int i)
        {
            if (i >= s.Length || s[i] != '"') return "";
            i++;
            StringBuilder sb = new StringBuilder();
            while (i < s.Length)
            {
                char c = s[i++];
                if (c == '"') break;
                if (c != '\\') { sb.Append(c); continue; }
                if (i >= s.Length) break;
                char e = s[i++];
                switch (e)
                {
                    case 'n': sb.Append('\n'); break;
                    case 'r': sb.Append('\r'); break;
                    case 't': sb.Append('\t'); break;
                    case 'b': sb.Append('\b'); break;
                    case 'f': sb.Append('\f'); break;
                    case 'u':
                        if (i + 4 <= s.Length) { sb.Append((char)Convert.ToInt32(s.Substring(i, 4), 16)); i += 4; }
                        break;
                    default: sb.Append(e); break;
                }
            }
            return sb.ToString();
        }
    }
}
