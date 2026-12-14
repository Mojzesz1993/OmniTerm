# OmniTerm

Wieloplatformowy emulator terminala z ujednoliconą warstwą powłoki, pełnym klientem SSH/SFTP, lokalną i zdalną przeglądarką plików, wbudowanym Asystentem AI, szyfrowanym sejfem haseł oraz logami aplikacji (**Windows / Linux / macOS**).

## Główne funkcje

- **Zastępstwo dla CMD, PowerShell, Bash i ZSH**:
  - Automatyczne wykrywanie lokalnych powłok: PowerShell 7 (`pwsh`), Windows PowerShell, CMD, Git Bash, dystrybucje WSL, ZSH, Bash, Fish, POSIX `sh`.
  - Ujednolicone **aliasy cross-platform** ładowane automatycznie w nowych kartach.
  - **Snippety z parametrami** (np. `docker logs -f --tail {{lines:100}} {{container}}`).
  - **Paleta poleceń (`Ctrl+Shift+P`)** oraz **klikalne URL-e i ścieżki plików** w terminalu (otwierające pliki w domyślnej aplikacji systemu).
- **Wielokartowy interfejs i dzielenie ekranu**:
  - Wiele kart z kolorowymi etykietami i zmianą nazw (dwuklik / PPM).
  - Rekurencyjne dzielenie ekranu (`Split Horizontal` / `Split Vertical`) z przeciąganiem proporcji.
  - **Tryb Broadcast Input** — jednoczesne wysyłanie komend do wszystkich paneli w karcie.
  - Wyszukiwanie w buforze (`Ctrl+F`) i nagrywanie logu sesji do pliku.
- **Wbudowany Asystent AI w terminalu (`Ctrl+K`)**:
  - Zintegrowany dolny pasek promptowania AI bezpośrednio pod terminalem (1. `Enter` generuje komendę, 2. `Enter` akceptuje i uruchamia, `Shift+Enter` wstawia bez uruchomienia, `Esc` wraca do terminala) + pełny czat AI w pasku bocznym.
  - Obsługa **Google Gemini**, **OpenAI**, **Anthropic Claude**, **lokalnej Ollamy (offline, bez klucza API)** oraz dowolnego endpointu OpenAI-compatible.
  - Klucze API szyfrowane systemowym `safeStorage` (DPAPI / Keychain / Secret Service) + detektor niebezpiecznych komend przed uruchomieniem.
- **Przeglądarka plików (Lokalna + SFTP)**:
  - Dostępna w pasku bocznym oraz jako dolna szuflada w każdym terminalu (lokalnym i SSH).
  - 3 tryby widoku: **Drzewko** (rozwijane katalogi), **Większe kafelki**, **Lista/Tabela**, z płynną zmianą szerokości paska bocznego i wysokości szuflady.
  - Synchronizacja `cd` z terminalem, podgląd plików tekstowych/konfiguracyjnych, otwieranie w domyślnej aplikacji systemu, tworzenie/zmiana nazwy/usuwanie, upload i download po SFTP.
- **Szyfrowany sejf (AES-256-GCM + scrypt)**:
  - Wszystkie dane wrażliwe — **adresy hostów/IP, porty, loginy, hasła, klucze prywatne SSH, passphrase, tunele i sekrety** — szyfrowane algorytmem **AES-256-GCM** z AAD i **scrypt** (`N=131072, r=8, p=1`).
  - Hasło główne (Master Password), zerowanie klucza w pamięci (`Buffer.fill(0)`), auto-blokada, auto-czyszczenie schowka, opcjonalne odblokowanie przez pęk kluczy systemu, eksport/import kopii `.vault` oraz własna ścieżka pliku sejfu (np. OneDrive / Syncthing).
- **SSH, SFTP i Tunele**:
  - Hasło, klucz prywatny (+ passphrase), **Jump Host / Bastion**, weryfikacja klucza hosta **TOFU**, import z `~/.ssh/config`, tunele Local (`-L`) i Remote (`-R`).
- **Wbudowany Pulpit Zdalny RDP w karcie (`IronRDP WASM`)**:
  - Sesje RDP uruchamiane bezpośrednio w karcie OmniTerm (również w split-screen obok PowerShell/SSH) z obsługą **NLA / CredSSP + TLS**, klawiatury PS/2, myszy, schowka, `Ctrl+Alt+Del`, dynamicznego skalowania oraz opcjonalnego tunelowania przez **SSH Bastion**.
  - Dane połączeń RDP (host, port, domena, login, hasło) są szyfrowane w tym samym sejfie AES-256-GCM.
- **Historia wykonywanych komend i Logi aplikacji**:
  - Historia z oznaczeniem źródła (`Terminal`, `AI`, `Snippet`, `Files`), przypinaniem ulubionych komend, filtrami i eksportem.
  - Logi aplikacji na żywo (`INFO` / `WARN` / `ERROR` z podziałem na moduły), rotowany plik `logs/omniterm.log` i eksport.
- **Personalizacja**:
  - 5 motywów: *Tokyo Night*, *Dracula*, *Catppuccin Mocha*, *Nord*, *Omni Light* oraz interfejs **PL / EN**.

## Uruchomienie i budowanie

```bash
# Instalacja zależności (w sieciach z firmowym CA na Windows: NODE_OPTIONS=--use-system-ca)
npm install

# Budowanie (renderer + Electron main)
npm run build

# Uruchomienie aplikacji desktopowej
npm start

# Tryb developerski (hot reload)
npm run dev

# Testy jednostkowe
npm test
```

## Pakowanie instalatorów (Windows / Linux / macOS)

```bash
# Windows (instalator NSIS + Portable)
node scripts/build-all.mjs --target=win

# Linux (.AppImage + .deb)
./build-all.sh linux

# macOS (.dmg + .zip x64/arm64)
./build-all.sh mac
```

Repozytorium zawiera również workflow [`.github/workflows/release.yml`](.github/workflows/release.yml), który po wypchnięciu taga `v*` automatycznie buduje natywne instalatory dla Windows, macOS i Linuxa w GitHub Actions.

## Skróty klawiszowe

- `Ctrl+K` — Fokus na dolny pasek AI w terminalu (`Esc` wraca do terminala)
- `Ctrl+Shift+P` — Paleta poleceń
- `Ctrl+Shift+T` — Nowa karta
- `Ctrl+Shift+W` — Zamknij kartę
- `Ctrl+Shift+D` — Podziel panel poziomo
- `Ctrl+Shift+E` — Podziel panel pionowo
- `Ctrl+Shift+B` — Pokaż / ukryj pasek boczny
- `Ctrl+F` — Wyszukiwanie w buforze terminala
- `Alt+1..9` — Szybkie przełączanie kart
