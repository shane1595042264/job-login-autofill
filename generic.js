"use strict";

// Login filler for any allowed site. It works only on sign-in, sign-up and
// verification-code steps, and judges each form on its own: a form with a
// password field, a verification-code field, a first "email, then Continue"
// step on a page that says sign in, log in or create an account, or a step the
// site's own file names. Newsletter, job-alert, contact, checkout, search and
// account-settings forms (delete, change or reset) it recognizes are left
// alone, and name, phone and country go only into sign-up forms. It submits
// only when every visible field in the form is one it recognizes, with the
// form's own button: one that says Sign in, Continue, Create account or the like
// (in some other languages too), or has no text, or, in a <form>, a submit
// button it doesn't know where the page says what the form is for (in another
// language, always). It never presses one it knows is for something else, such
// as Delete, Save or Subscribe, and won't click through application pages.
const Generic = (() => {
  const PHONE_RE = /phone|mobile|cell/i;
  // A password in a text box (its Show button turns it into one) says so, or
  // its id or name is just "pass" or "pwd". "Year of passing", a passport, a
  // work pass, a password hint and a passwordless sign-in aren't the password.
  const PASSWORD_RE = /pass[ _-]?(word|wd|wort|phrase)(?!less|[\W_]*(hint|question|answer|reminder|clue))|mot de passe/i;
  const PASS_NAME_RE = /^(user|login|new|confirm|re|txt)?[-_]?(pass|pwd|psw|pswd)[-_]?\d?$/i;
  // "Friend's email", "Alternate email": not the one to sign in with.
  const OTHER_EMAIL_RE = /\b(friend|referrer|referee|recruiter|manager|supervisor|colleague|parent|guardian)(['’]?s)?['’]? e-?mail\b|\b(referral|reference|emergency|alternat(e|ive)|secondary|second|additional|backup|recovery) e-?mail\b/i;
  // Order matters: the first rule that matches a field wins.
  const FIELD_RULES = [
    ["code", /otp|one.?time|passcode|code/i], // emailed verification codes
    ["password", PASSWORD_RE],
    ["firstName", /given|first.?name|fname/i],
    ["lastName", /family|last.?name|surname|lname/i],
    ["phone", PHONE_RE],
    ["email", /e-?mail|user.?name|user.?id|login/i],
  ];
  // ZIP, postal, promo, gift card, referral and invitation codes, a phone's
  // country or area code, a card's security code (CVC) and job codes say "code"
  // too but aren't emailed verification codes.
  const NOT_A_CODE_RE = /postal|post.?code|zip|promo|coupon|discount|voucher|gift.?(card|code)|referral|invit\w*.?code|(country|area|dial(l?ing)?|calling|phone).?code|country\W+(phone|calling|dial\w*)\W+code|cvc|cvv|card\W*(security\W*)?code|(job|req\w*|position).?code/i;
  // A whole phone number: "Mobile phone (with country code)", "Phone number, including area code".
  const WITH_CODE_RE = /(with|incl\w*)[^)]*(country|area).?code/i;
  // A field that says what kind of code it wants. One that only says "code" (a
  // booking reference, a "redeem code" box) counts only alone in its form, right
  // after this extension submitted a sign-in or sign-up on this site, or where
  // the form says it was emailed.
  const VERIFY_CODE_RE = /otp|verif|one.?time|passcode|two.?(step|factor)|2fa|mfa|(sign|log).?in.?code|auth\w*.?code/i;
  const EMAILED_CODE_RE = /\b(sent|e-?mailed)\b[^.!?]{0,80}\b(code|e-?mail|inbox)\b|\bcode\b[^.!?]{0,60}\b(sent|e-?mailed)\b|\bcheck your (e-?mail|inbox)\b|\bverif(y|ication)\b.{0,30}\b(e-?mail|identity|account|code)\b/i;
  const COUNTRY_RE = /country|region/i; // dropdowns: country, or country calling code
  // Email and password are refilled if cleared, a few times at most: a box that
  // never keeps its value would take the focus forever. Others are filled once.
  const REFILL_KINDS = new Set(["email", "password"]);
  const MAX_FILLS = 6;
  // What each kind of step gets. Name, phone and country only go into sign-up forms.
  const FILL_KINDS = {
    signin: ["email", "password", "code"],
    signup: ["email", "password", "firstName", "lastName", "phone", "country", "code"],
    code: ["code", "email"],
    email: ["email"],
    site: ["email", "password", "firstName", "lastName", "phone", "country", "code"],
  };
  const SIGNUP_KINDS = ["firstName", "lastName", "phone", "country"];
  const IGNORED_TYPES = /^(hidden|submit|button|reset|image|file|checkbox|radio|search|range|color)$/;
  const DATE_TYPES = /^(date|datetime-local|month|week|time)$/;
  const HONEYPOT_RE = /beecatcher|honey[-_ ]?pot/i;
  // Tabs that switch between "Sign in" and "Sign up" panels aren't buttons that submit.
  const BUTTONS = 'button:not([role="tab"]), input[type="submit"], input[type="button"], [role="button"]';
  const SUBMIT_TEXT_RE = /^(continue|next|sign ?in|log ?in|log ?on|sign ?on|create (an |a |your |new )?(account|profile)|register|sign ?up|submit|proceed|verify)\b/i;
  const SIGNIN_BUTTON_RE = /^(sign ?in|log ?in|log ?on|sign ?on)\b/i;
  const CREATE_BUTTON_RE = /^(create (an |a |your |new )?(account|profile)|register|sign ?up|new user)\b/i;
  // A first step that asks only for the email counts only if its own button says one of these.
  const EMAIL_STEP_TEXT_RE = /^(continue|next|sign ?in|log ?in|log ?on|sign ?on)\b/i;
  // ...or asks for an emailed code or sign-in link, in these words only: a promo
  // code ("Get my code"), a pass for an event and an app's link are asked for in
  // similar ones.
  const EMAIL_CODE_TEXT_RE = /^(?!get my code\b)(send|get|request|receive|e-?mail)( me| us)?( an?| the| my)?( sign[- ]?in| log[- ]?in| access| one[- ]?time| single[- ]?use| verification| security| confirmation| authentication| magic| secure| temporary| e-?mail| \w+[- ]digit)*( (pass)?code| otp| pin| link| one[- ]?time (password|pin)| (sign|log)[- ]?in e-?mail)(\W*$|\W+(to|via|by|and|&)\W.{0,12}\b(e-?mail|inbox|sign|log|continue)\b)/i;
  // The same in other languages. (\b would take the "é" in "créer" for the end
  // of a word, and Japanese, Chinese and the like put no spaces between words.)
  const wholeText = (words) => new RegExp(`^(${words})[\\s\\p{P}\\p{S}]*$`, "iu");
  const hasWord = (words, unspaced) => new RegExp(`(?<!\\p{L})(${words})(?!\\p{L})|${unspaced}`, "iu");
  const SIGNIN_ABROAD = "anmelden|anmeldung|meld(en sie sich|e dich)( \\S+)? an|einloggen|logg(en sie sich|e dich)( \\S+)? ein|(se |me )?connecter|(je me )?connecte|connectez[- ]vous|connexion|s['’]identifier|identifiez[- ]vous|ouvrir une session|iniciar sesi[oó]n|inici[ae] sesi[oó]n|inicio de sesi[oó]n|inici(ar|e) sess[aã]o|entrar|acceder|accede|acessar|ingresar|accedi|inloggen|aanmelden|logga in|log ind|logg inn|kirjaudu( sisään)?|kirjautuminen|zaloguj( się)?|logowanie|přihlásit( se)?|přihlášení|prihlásiť( sa)?|prihlásenie|bejelentkezés|belépés|autentificare|conectare|g[iİ]r[iİ]ş( yap)?|oturum aç|войти|вход|увійти|вхід|σύνδεση|đăng nhập|masuk";
  const SIGNIN_UNSPACED = "ログイン|サインイン|登录|登錄|登入|로그인|تسجيل الدخول|เข้าสู่ระบบ|התחבר";
  const SIGNIN_ABROAD_RE = wholeText(`(jetzt |hier )?(${SIGNIN_ABROAD})|(${SIGNIN_UNSPACED})(する|하기)?`);
  const SIGNIN_ABROAD_WORDS_RE = hasWord(SIGNIN_ABROAD, SIGNIN_UNSPACED);
  // These also mean subscribe, or register (for an event, too).
  const EITHER_RE = /^(jetzt |hier )?(aan|an)?melde?/i;
  // "Mit SSO anmelden", "Accedi con SPID": another way in.
  const OTHER_WAY_ABROAD_RE = hasWord("mit|über|per|via|avec|con|com|tramite|met|med|przez|pomocí|přes|через|bằng|dengan", "で(ログイン|サインイン)|로 ?로그인|微信|扫码|短信");
  const NEXT_ABROAD_RE = wholeText("weiter|fortfahren|continuer|suivant|poursuivre|continuar|siguiente|avançar|próxim[oa]|avanti|continua|prosegui|volgende|doorgaan|verder|nästa|fortsätt|næste|fortsæt|neste|fortsett|seuraava|jatka|dalej|kontynuuj|další|pokračovat|tovább|următorul|devam( et)?|[iİ]leri|далее|продолжить|далі|продовжити|次[へに](進む)?|続行|続ける|下一步|继续|繼續|다음|계속|التالي|متابعة|tiếp tục|lanjutkan|berikutnya");
  const CONFIRM_ABROAD = "bestätigen|verifizieren|überprüfen|prüfen|vérifier|confirmer|valider|verificar|confirmar|validar|comprobar|verifica|conferma|convalida|bevestigen|verifiëren|controleren|bekräfta|verifiera|bekræft|bekreft|vahvista|potwierdź|zweryfikuj|potvrdit|potvrdiť|ověřit|overiť|megerősítés|ellenőrzés|confirmă|verifică|doğrula|onayla|подтвердить|проверить|підтвердити|перевірити|xác nhận|xác minh|konfirmasi|verifikasi";
  const CONFIRM_UNSPACED = "確認|認証|検証|验证|驗證|确认|확인|인증|تحقق|تأكيد";
  const CONFIRM_ABROAD_RE = wholeText(`${CONFIRM_ABROAD}|(${CONFIRM_UNSPACED})(する|하기)?`);
  const CONFIRM_ABROAD_WORDS_RE = hasWord(CONFIRM_ABROAD, CONFIRM_UNSPACED);
  const SEND_ABROAD_RE = wholeText("send( inn)?|absenden|senden|abschicken|einreichen|envoyer|soumettre|enviar|invia|verzenden|versturen|skicka( in)?|lähetä|wyślij|odeslat|odoslať|küldés|trimite|gönder|отправить|надіслати|відправити|送信(する)?|提交|送出|제출(하기)?|إرسال|gửi|kirim");
  // Creating an account, but not "Registered Nurse", "Registrar", "déjà inscrit",
  // "Content Creation", "Técnico de alta tensión" or 登録販売者.
  const CREATE_ABROAD_RE = new RegExp(
    [
      "(?<!\\p{L})(cr[ée]e[rz]|crée|cree (una|su|tu)|cr[ée]ation(?=.{0,20}(compte|profil|espace|identifiant))|compte cr[ée]ation|crear|creaci[oó]n|crea (un|una|il|la|tu|su|el|account|cuenta|profilo|perfil)|creare|creează|criar|cri[ae]|cria[çc][aã]o)(?!\\p{L})",
      "(?<!\\p{L})(inscr[ií](?!t)|inscre|iscri(?!tt)|(dar(se|me|te)?|date) de alta(?!\\p{L}))|cadastr(?!al)|s['’]enregistrer",
      "(?<!\\p{L})(erstellen|anlegen|erstellung|luo (tili|uusi|oma|käyttäjä|profiili)|skapa|daftar(?! (lowongan|pekerjaan|kar[iy]))|maak .{0,15}(account|profiel))(?!\\p{L})|aanmaken",
      "(?<!en)reg[ií]st(?!ered|rars?(?!\\p{L}|-)|ry|riert|rad|rato|rerad|reerd|rert|rovan)|regisz(?!trált)|rekisterö(?!ityn)|rejestr(?!owan)",
      "(?<!\\p{L})(opret(?!holde|tet)|opprett(?!hold|et))|utw[oó]rz|za[lł][oó][zżž]|vytvo[rř]|l[ée]trehoz|kay[ıi]t(?!l)|kaydol|üye ol|oluştur",
      "регистр(?!ирован|атор|атур)|реєстр(?!ован|атор|атур)|создать|создани|створ|đăng ký|tạo tài khoản|buat akun|إنشاء",
      "(?<!\\p{L})((neue[rsn]?|nouve(au|l|lle)|nuev[oa]|nov[oa]|nuov[oa]|nieuwe?|ny|uusi|now[ey]|nov[ýé]|yeni|нов(ый|ая)) (candidat|kandidat|bewerber|nutzer|benutzer|utilisat|usuario|usuário|utente|gebruiker|bruge?r|använd|użytkown|uživatel|kullanıcı|пользоват|konto|compte|cuenta|conta|account|účet)|neu hier)",
      "创建(?!人)|建立(新)?[帐账帳]|(注册|註冊)(?!会计|會計|护士|護士|工程|建筑|建築)|登録(?!済|販売|情報|解除|し(た|てい)|され|の(メール|アドレス|ID|電話))|新規(会員|登録|作成|アカウント|ユーザ)|(アカウント|プロフィール|マイページ|ユーザー?|ID)(を|の)?(新規)?作成|^作成|가입|(?<!이력서 ?)등록|만들기",
    ].join("|"),
    "iu"
  );
  // "Konto erstellen": what an email-first sign-up must say, as in English below.
  const CREATE_ACCOUNT_ABROAD_RE = /(konto|profil|account)[ -]?(erstell|anleg|eröffn)|cr[ée](er|ez|ation)(?!\p{L}).{0,15}(compte|profil)|cre(ar|a|e|aci[oó]n)(?!\p{L}).{0,12}(cuenta|perfil|account|profilo)|cri(ar|e|a|a[çc][aã]o)(?!\p{L}).{0,12}(conta|perfil)|(account|profiel) aanmaken|maak .{0,15}(account|profiel)|skapa .{0,10}(konto|profil)|oppre?tt?\p{L}* .{0,10}(konto|profil|bruk?g?er)|luo .{0,10}(tili|profiili)|(utwórz|załóż) .{0,10}(konto|profil)|vytvo[rř]\p{L}* .{0,10}účet|fiók létrehoz|cre(are|ează) .{0,10}cont|hesap oluştur|созда\p{L}* .{0,15}(аккаунт|уч[её]тн|профил)|створ\p{L}* .{0,15}(акаунт|обліков|профіл)|アカウント.{0,3}作成|会員登録|新規登録|(创建|注册)[帐账]|(註冊|建立)帳|계정 ?(만들기|생성)|회원 ?가입|tạo tài khoản|buat akun|إنشاء حساب/iu;
  // "Déjà inscrit ?", "Bereits registriert?": for people with an account.
  const HAS_ACCOUNT_ABROAD_RE = hasWord("d[ée]j[aà]|bereits|schon (ein(en)? )?(konto|account|registriert|angemeldet|kunde)|ya (est[aá]s|tienes?|eres|soy|registrad[oa])|gi(à|a['’])|já|al (een|geregistreerd|aangemeld)|redan|allerede|już|již|už|уже|вже|zaten", "登録済|お持ちの|已有|已注册|已註冊|이미");
  // "Regístrate para acceder a las ofertas" is about signing up only.
  const PURPOSE_RE = /(?<=\S)\s+(para|pour|per|om|um)\s.*$/i;
  // "Forgot your password?" in other languages. (A German job in "Herstellung", a
  // Dutch one in "Herstel", debt collection, a company called Lupa or Korean
  // for "find jobs" don't say so.)
  const PASSWORD_ABROAD = "passwor[dt]|kennwort|mot de passe|contrase[nñ]a|senha|palavra-passe|wachtwoord|l[öo]senord|adgangskode|kodeord|passord|salasana|(has[lł]|hesl)(o|a|em)(?!\\p{L})|jelsz|parol[aă]|[sş]ifre|парол|パスワード|密码|密碼|비밀번호|mật khẩu|sandi(?!\\p{L})|كلمة المرور";
  const NEW_PASSWORD_ABROAD = `((?<!\\p{L})(neue[sn]?|nouveau|nueva|nova|nuova|nieuwe?|nytt|nyt?|uusi|nowe|nov[ée]|új|yeni|новый|новий)|新しい|新|새) ?(${PASSWORD_ABROAD})`;
  const FORGOT_ABROAD_RE = new RegExp(
    [
      "(?<!\\p{L})(mot ?de ?passe)?oubli|vergessen|vergeten|zur[üu]e?cksetz|r[ée]initialis|olvid|restablec|esquec|redefini[rçc]|dimentic|reimpost|gl[öo]mt|glemt|återställ|nulstil|tilbakestill|unohtu|unohdi|zapomn|zapomen|przypomn|elfelejt|(?<!\\p{L})(uitat|unut(?!t))|sıfırla|mot[ -]?de[ -]?passe[ -]perdu|nie pami[eę]tasz|잊|초기화|重[設设]|リマインダ|забы|забул|сброс|忘|再設定|再発行|重置|找回|재설정|(비밀번호|아이디|계정)\\s*찾기|quên|نسيت|استعادة",
      `(herstel(?!l(er|ung))|r[ée]cup[ée]r|ripristin|odzysk|obnov|восстанов|відновл|lupa)\\p{L}*((?! - )[^|:·•–—]){0,20}(${PASSWORD_ABROAD}|konto|compte|cuenta|conta|account|acces)`,
      `(${PASSWORD_ABROAD}|konto|account)\\p{L}*((?! - )[^|:·•–—]){0,12}(herstel(?!l(er|ung))|r[ée]cup[ée]r|odzysk|obnov|восстанов|відновл)`,
      NEW_PASSWORD_ABROAD,
    ].join("|"),
    "iu"
  );
  const NEW_PASSWORD_ABROAD_RE = new RegExp(NEW_PASSWORD_ABROAD, "iu");
  const PASSWORD_ABROAD_RE = new RegExp(PASSWORD_ABROAD, "iu");
  // Buttons for other tasks: in English, and in other languages delete, change,
  // save, search, buy, subscribe, sign out, cancel, show, send a new code...
  const OTHER_TASK_RE = /\b(search|find|request|download|unlock|learn|close|exit|skip|no,? thanks|not now|later|decline|reject|(log|sign)[ -]?(out|off)|start over|try again|clear|edit|change|upload|import|attach|browse|disconnect|opt out|leave|discard|contact|help|quit|remind|different|another|switch|not you|lock|revoke|end session|merge|transfer|block|report|rsvp|book|print|share|refer|keep me)\b|^\W*\?\W*$/i;
  // ...those that are always a sign-in's, next to an email and one password...
  const SIGNIN_TASK_RE = /^(go|enter|ok|(access|open|view|go to|enter) (my |your )?(account|profile|portal|dashboard|applications?))\W*$/i;
  // ...and those that are one only where the page says it creates an account.
  const SIGNUP_TASK_RE = /\b(join|apply|save|send|get started)\b/i;
  const OTHER_TASK_ABROAD_RE = new RegExp(
    [
      "l[öo]e?sch|kündig|deaktiv|supprim|clôtur|d[ée]sactiv|elimin|borrar|excluir|apagar|cancella|disattiv|verwijder|radera|poista|usuń|smazat|odstran|удал|видал|削除|删除|刪除|삭제|탈퇴|退会|حذف|hapus|xóa",
      "(?<!\\p{L})(ver)?[äa]nder(e|n|ung)|aktualis|modifi|cambi|chang|altera|mudar|atualiz|actualiz|aggiorn|wijzig|bijwerk|uppdater|oppdater|opdater|zmie[nń]|změn|módosít|frissít|değiştir|güncelle|измен|обнов|змін|онов|変更|更新|修改|更改|변경|수정|تغيير|تحديث",
      "speicher|(?<![sm]['’])(?<!\\p{L})enregistr(?!ez-vous)|guardar|salvar?(?!\\p{L})|opslaan|bewaren|spara|lagre|tallenna|zapisz|uložit|kaydet|сохран|зберег|保存|储存|儲存|저장|حفظ|simpan",
      "(?<!\\p{L})such|recherch|buscar|pesquisar|procurar|zoek|(?<!\\p{L})(cerca|sök|søg|søk)(?!\\p{L})|^\\W*ara\\W*$|szukaj|hledat|найти|поиск|пошук|検索|搜索|搜尋|검색|herunterlad|t[ée]l[ée]charg|descarg|baixar|scarica|ladda ner|download",
      "(?<!\\p{L})(kasse|caisse|cassa|kassa|warenkorb|panier|carrito|cesta|carrinho|carrello|afrekenen|varukorg|kurv|handlekurv|koszyk|košík|sepet)(?!\\p{L})|winkelwagen|корзин|кошик|カート|レジ|购物车|購物車|结账|結帳|장바구니",
      "kauf(?!land)|bestel|zahl(en|ung)|achet|pay(er|ez)|command(er|ez)|(?<!\\p{L})(compra|pag[ao]|acquist|ordina|osta(?!\\p{L})|öde(?!\\p{L}))|betal|köp|kjøp|(?<!\\p{L})køb|zapłać|(?<!\\p{L})kup(ić| )|zaplat|koupit|fizet|satın al|купит|оплат|購入|支払|购买|支付|付款|購買|구매|결제|شراء|دفع|thanh toán|bayar",
      "abonn|abbon|abone|suscri|subscr|assinar|prenumer|subskryb|feliratkoz|подпис|підпис|購読|订阅|訂閱|구독|اشتر",
      "abmeld|d[ée]sinscri|de baja|afmeld|uitschrijv|d[ée]conne[cx]|cerrar|terminar sess|(?<!\\p{L})(sair|esci)(?!\\p{L})|uitlog|logga ut|log ud|logg ut|wylog|odhl[aá][sš]|выйти|ログアウト|退出|登出|로그아웃",
      "abbrech|zur[üu]ck|(?<!ab)schlie(ß|ss)en|annul|retour|précédent|cancelar|vol(ver|tar)|atr[aá]s|anterior|indietro|terug|sluiten|avbryt|tilbage|tilbake|tillbaka|peruuta|takaisin|anuluj|wstecz|zrušit|zpět|mégse|vissza|iptal|(?<!\\p{L})geri(?!\\p{L})|отмен|назад|закрыть|скас|キャンセル|戻る|取消|返回|취소|뒤로|إلغاء|رجوع|hủy|batal|kembali",
      "erneut|nochmal|noch einmal|neuen code|renvoyer|nouveau code|reenviar|(nuevo|otro|novo) c[oó]digo|nuovo codice|di nuovo|reinvia|opnieuw|nieuwe code|ny kod|uudelleen|ponownie|nowy kod|znovu|újra|yeniden|tekrar|повторн|снова|новый код|再送|重新|重发|重發|다시|재전송|إعادة",
      "überspring|nein,? danke|später|ablehn|hilfe|hochlad|bearbeit|(?<!\\p{L})(passer|ignorer|aide)(?!\\p{L})|non merci|plus tard|refuser|omitir|saltar|no,? gracias|más tarde|rechazar|ayuda|pular|agora não|mais tarde|recusar|ajuda|non ora|più tardi|rifiuta|aiuto|overslaan|nee,? bedankt|weigeren|hulp|hoppa över|nej tack|hjälp|spring over|nej tak|hjælp|hopp over|nei takk|hjelp|スキップ|後で|拒否|ヘルプ|跳过|稍后|拒绝|帮助|건너뛰기|나중에|거부|도움말",
      "anzeigen|einblenden|ausblenden|afficher|masquer|mostrar|ocultar|mostra|nascondi|tonen|weergeven|verbergen|(?<!\\p{L})(visa|dölj|vis|skjul)(?!\\p{L})|näytä|piilota|pokaż|ukryj|zobrazit|skrýt|göster|gizle|показать|скрыть|表示|隠す|显示|隐藏|顯示|隱藏|보기|숨기기",
    ].join("|"),
    "iu"
  );
  // "Konto löschen", "Changer le mot de passe": a form under such a heading
  // isn't a sign-in.
  const DANGER_HEADING_ABROAD_RE = new RegExp(
    [
      `(konto|profil|account|profiel|adresse|(${PASSWORD_ABROAD})\\p{L}*|e-?mail\\S*|benutzername|daten)( \\S+)? (l[öo]schen|schlie(ß|ss)en|k[üu]ndigen|deaktivieren|[äa]ndern|aktualisieren|verwijderen|sluiten|opzeggen|wijzigen|veranderen)|(hesab|hesap|profil|[sş]ifre|parola)\\p{L}* (sil|kapat|değiştir|güncelle)`,
      `(?<!\\p{L})(supprimer|(suppression|modification|fermeture|cl[ôo]ture) d[eu]|fermer|cl[ôo]turer|d[ée]sactiver|modifier|changer|changement|eliminar?|eliminaci[oó]n|eliminazione|borrar|cerrar|cancelar|cancelaci[oó]n|cancelamento|desa(c)?tivar|cambiar?|cambio de|modificar?|actualizar|atualizar|alterar|mudar|excluir|exclus[ãa]o|apagar|encerrar|cancella(re|zione)?|chiudi|disattiva|aggiorna|l[öo]schung|verwijder(en)?|wijzig(en)?|radera|ta bort|avsluta|ändra|byt|slett?|endre|ændr|skift|poista|vaihda|usuń|usunięcie|usuwanie|zmień|smazat|smazání|zrušit|zrušení|změnit|törlés|удал\\p{L}+|измен\\p{L}+|смен\\p{L}+|видал\\p{L}+|змін\\p{L}+)(?!\\p{L})((?! - )[^|:·•–—?!.]){0,25}(${PASSWORD_ABROAD}|konto|konta|compte|profil|cuenta|conta|perfil|account|e-?mail|correo|adress|indirizzo|usuario|tili(?!\\p{L})|úč[eě]?t|fiók|hesap|аккаунт|профил|почт|пошт|cadastro|registro|espace|donn[ée]es|identifiants|dados|datos|dati(?!\\p{L})|daten)`,
      "(?<!\\p{L})(dar(se|me|te)?|date) de baja(?!\\p{L})",
      "(アカウント|パスワード|メールアドレス|(会員)?(登録)?情報)(を|の)?(削除|変更)|登録(を|の)?解除|退会|(注销|删除)[账帐]|[账帐][号户](注销|删除)|(修改|更改)密码|(刪除|註銷)帳|帳[號戶](註銷|刪除)|(修改|更改|變更)密碼|(계정|이메일|비밀번호|회원 ?정보) ?(삭제|변경|수정)|탈퇴",
    ].join("|"),
    "iu"
  );
  // A lone email box about something else in other languages: apply as a guest,
  // job alerts, and (where the page only says "Anmelden") an event.
  const GUEST_ABROAD_RE = /(?<!\p{L})(als gast|gastzugang|invité(?!\p{L})|(comme |qu['’])invit[ée]|invitado|convidado|ospite|som g[äj]st|som gæst|vieraana|jako gość|vendégként|misafir|как гость|sem(?!\p{L})[^.:?!|]{0,25}(conta(?!\p{L})|cadastr|registr|inscri|login|iniciar|criar|perfil)|(ohne|sans|sin|senza|zonder|utan|uden|uten|ilman|bez|fără|без)(?!\p{L})[^.:?!|]{0,25}(konto|konta|account|compte|cuenta|conta|cont|profil|registr|registo|inscri|iscri|enregistrer|cadastr|rejestr|anmeld|aanmeld|einlog|inlog|login|logg?|connexion|connecter|cr[ée]er|crear|creare|skapa|opret|iniciar|acced|účtu|přihl|tili|rekister|kirjaut|регистр|аккаунт|вход))|ゲスト|(登録|ログイン)((せ|し)ず|しないで|な[しく]|不要)|(免|无需|無需)(登|注|註)|游客|访客|訪客|비회원|게스트|(로그인|가입|계정|등록) ?없이|(üye|giriş|kayıt)\p{L}*( ol| yap)?madan|üyeliksiz|nélkül|زائر/iu;
  const NEWS_ABROAD_RE = /job-?abo|stellenabo|job-?agent|job-?alarm|job-?mail|suchagent|rundbrief|infobrief|talent-?pool|vacature-?(alert|mail)|job-?alert|alertes? (emploi|job)|alertas? de (empleo|trabajo|vaga|emprego)|bolet[ií]n|boletim|avvisi (di )?lavoro|nyhedsbrev|nyhetsbrev|uutiskirje|biuletyn|zpravodaj|hírlevél|bülten|рассылк|розсилк|メルマガ|ニュースレター|メール配信|电子报|電子報|订阅|訂閱|뉴스레터|구독/iu;
  const EVENT_ABROAD_RE = /veranstaltung|infoabend|infotag|karrieretag|messe(?!\p{L})|schulung|[ée]v[ée]nement|bijeenkomst|open ?(dag|huis)|meeloopdag|offenen? tür|schnupper|probetag|portes ouvertes|puertas abiertas|portas abertas|porte aperte|öppet hus|åbent hus|åpent hus|journée|salon|evento|feria|fiera|мероприят|イベント|説明会|セミナー|活动|活動|행사|설명회/iu;
  // "Set up your account", "Become a member" (but not "Join our team", on many
  // careers sites): with "Only sign in", a button whose words don't say sign in
  // isn't pressed under these.
  const JOIN_HEADING_RE = /\b(set ?up|activate|become an?|join(?! (us|our|the|an?)\b)|new (to|here)|get started)\b/i;
  // An email-first sign-up must say it creates an account or profile, or just
  // Register or Sign up: "Sign up for updates" and "Register for the webinar"
  // are something else.
  const CREATE_ACCOUNT_WORDS_RE = /\bcreate\b.{0,25}\b(account|profile)\b|\bcreate[ _-]?account\b|\bnew (user|candidate)\b|\b(register|sign ?up)\b.{0,25}\b(account|profile)\b/i;
  const PLAIN_SIGNUP_RE = /^\W*((job )?(user|candidate|applicant|seeker|member)s? )?(register|registration|sign[ -]?up)( now| here| today| for free)?\W*$/i;
  const EVENT_RE = /\b(events?|webinars?|workshops?|conferences?|summits?|meet-?ups?|courses?|tickets?|giveaways?|contests?)\b/i;
  // Another way in ("Sign in with SSO", "Log in with a passkey"), not the form's
  // own button, unless the form has no other.
  const OTHER_WAY_RE = /^(continue|(sign|log) ?(in|on|up)|register) (with|using|via|through)\b(?!.*\b(password|e-?mail|user ?name|credentials)\b)/i;
  // Never a login's button: "Continue as guest", "Continue without signing in",
  // or a checkout's "Continue to shipping".
  const NOT_SIGNIN_BUTTON_RE = /\b(guest|without|shipping|delivery|billing|payment|order|check ?out|cart|basket)\b/i;
  // A code step may also be confirmed with these.
  const CODE_STEP_TEXT_RE = /^(confirm|done|validate)\b/i;
  const SKIP_TEXT_RE = /google|linkedin|apple|facebook|microsoft|indeed|github|forgot|cancel|back|reset|show|hide|toggle|visib|reveal|resend|new code/i;
  // Never pressed, and a form with one of these buttons is never filled (unless it has a Sign in button).
  const DANGER_TEXT_RE = /\b(delet\w*|remov\w*|deactivat\w*|close (my |your |the )?account|withdraw\w*|unsubscrib\w*|subscrib\w*|purchase|buy|check ?out|place (my |your |the |an )?order|pay|payment|donat\w*|save changes|update\w*)\b/i;
  const CLOSE_ACCOUNT_RE = /\b(delet\w*|deactivat\w*|close|remov\w*)\b.{0,20}\b(account|profile)\b/i;
  // A form under a heading like these is left alone, unless the heading also says sign in.
  const DANGER_HEADING_RE = /\b(delet\w*|remov\w*|deactivat\w*|close|cancel|withdraw\w*)\b.{0,30}\b(account|profile|membership|subscription|application)\b|\b(change|update|reset|edit|recover)\b.{0,20}\b(password|e-?mail|user ?name|login|details|profile)\b|\bpassword\b.{0,15}\b(reset|recovery|expired?|change)\b|\b(set|choose|create|enter)\b.{0,25}\bnew password\b|\bset ?up\b.{0,30}\b(two.?(step|factor)|2fa|mfa|authenticat\w*)|\bauthenticator\b|\badd\b.{0,25}\be-?mail\b|\b(backup|back-up|recovery|secondary|alternate|another|second|new) e-?mail\b|forgot|newsletter|subscri/i;
  // Newsletter, job-alert, lead and "stay in touch" boxes are never a sign-in.
  const NEWSLETTER_RE = /newsletter|nieuwsbrief|infolettre|subscri|mailing list|job alerts?|talent (community|network)|notify me|get notified|stay (up to date|in touch|informed|connected)|special offers|promotions|wait ?list|early access|\d+ ?% off|discount|request a demo|(get|request) a (custom |free )?quote|(e-?mail|communication|contact|notification|marketing|alert) preferences/i;
  // Nor is a lone email box under one of these: apply as a guest, refer a
  // friend, get the app, finish later or on your phone, a shop's welcome offer.
  const OTHER_BOX_RE = /\bas (a )?guest\b|\bwithout (an |your )?(account|profile)\b|\bwithout (signing|logging|registering|creating)\b|\b(refer|tell|invite|share)\b.{0,20}\b(friends?|colleagues?|page|job)\b|\b(get|download|install) (the|our) (\w+ )?app\b|\b(never|don.?t) miss\b|\bbe (the |among the )?first to (know|hear)\b|\bfree (shipping|gift)\b|\bwelcome (offer|gift)\b|\bno account\b.{0,3}\b(no problem|needed|required|necessary)\b|\blater\b|\bon (your|a|another) (computer|desktop|laptop|phone|mobile|tablet|device)\b/i;
  // ...or one with words like these beside it, and none about signing in or
  // creating an account.
  const OFFER_RE = /\d+ ?% off\b|[$£€] ?\d+ off\b|\bsave [$£€] ?\d|\b(your|a) first (order|purchase)\b|\b(jobs?|roles?|openings?|news|updates?|tips|offers?|deals?)\b.{0,40}\b(in|into|to) your inbox\b|\bfirst to (know|hear)\b|\bnewsletter\b|nieuwsbrief|infolettre|\bjob alerts?\b/i;
  // A password box that asks for the one you have now: an account-settings form.
  const CURRENT_PASSWORD_RE = /current|old|existing|present/i;
  // "New email address", "New username": changing an account's login.
  const NEW_LOGIN_RE = /\bnew (e-?mail|user ?name|user ?id|login)\b/i;
  // Words that make a page a sign-in page, in its address, title or heading.
  const SIGNIN_WORDS_RE = /\b(log|sign)[ _-]?(in|on)\b/i;
  const AUTH_PATH_RE = /(^|\/)(auth|authenticate|authentication|sso)(\/|\.|$)/i;
  // Job titles say checkout and account recovery too: "Checkout Supervisor".
  const NOT_A_JOB = "(?!\\W+(\\w+\\W+)?(supervisor|manager|operator|operative|associate|clerk|cashier|assistant|attendant|lead(er)?|specialist|engineer|developer|designer|analyst|agent|rep|representative|coordinator|collector|officer|director|team|staff|crew|host|member|colleague)\\b)";
  // A lost login, but not a "Recovery Room Nurse", a "Reset Merchandiser" or an
  // "Applicant Login".
  const FORGOT_RE = new RegExp(
    [
      /\b(forgot(ten)?|lost|reset(ting)?|recover(ing)?|retrieve)( (your|my|the|a|an|old))*( \w+)? (password|passcode|user ?(name|id)|log ?in|e-?mail|account|credentials)\b/,
      /\b(password|account|user ?name|log ?in)[ -](reset|recovery)\b/.source + NOT_A_JOB,
      /\bpassword (assistance|help)\b|\b(need|request|get|want|send)\b.{0,12}\bnew password\b|\b(don.?t|do not) (know|remember) (your|my) password\b/,
      /(^|[|:·•–—-])\s*(forgot|reset|recover)\W*($|[|:·•–—-])/,
      /\bfind (your|my) (\S+ )?account\b|\bunlock (your|my) account\b|\bback into (your|my) account\b/,
      /\b(trouble|help) (signing|logging)\b|\b(sign|log)[ -]?in help\b|\bcan(no|['’])?t ((sign|log) ?in|access)\b/,
    ].map((re) => re.source || re).join("|"),
    "i"
  );
  const FORGOT_PATH_RE = /(^|\/)(forgot|reset|recover|lost|retrieve)(ten)?[-_]?(your|my)?[-_]?(password|passwd|pwd|user-?name|user-?id|account(?!ant)|login|credentials|e-?mail)|(^|\/)(forgot|reset|recover|recovery)(\/|\.|$)|(password|account|user-?name)[-_/]?(reset|recovery|forgot|lost|assistance|help)(?=$|[/.]|[-_]?(request|form|confirm|page|e-?mail|link|code|verif))/i;
  const CREATE_WORDS_RE = /\bcreate\b.{0,25}\b(account|profile)\b|\bcreate[ _-]?account\b|\bregist(er|ration)\b|\bsign[ _-]?up\b|\bnew (user|candidate)\b/i;
  // Shops: nothing on a checkout or cart page is filled (a "Checkout Supervisor" job isn't one).
  const SHOP_PATH_RE = /(^|\/)(checkouts?|cart|basket)(\/|\.|$)/i;
  const SHOP_WORDS_RE = new RegExp(String.raw`\bcheck-?outs?\b${NOT_A_JOB}|\b(shopping|your) (cart|bag|basket)\b`, "i");
  // Account settings and preferences pages, not a cookie notice or a job in "Clinical Settings".
  const SETTINGS_PATH_RE = /(^|\/)(settings|preferences)(\/|\.|$)/i;
  const SETTINGS_RE = /\b(account|profile|user|my|security|log ?in|password|personal|notification|communication|contact|e-?mail|alert) (settings|preferences)\b|(^|[|:·•–—-])\s*(settings|preferences)\s*($|[|:·•–—-])|\b(log|sign)[ -]?in (&|and|\+) security\b|\bsecurity (&|and|\+) (log|sign)[ -]?in\b|\b(log|sign)[ -]?in methods\b/i;
  // Page regions that hold their own forms (site header, footer, menus, sidebars, dialogs).
  const LANDMARKS = "header, footer, nav, aside, [role='banner'], [role='contentinfo'], [role='navigation'], [role='complementary']";
  const SECTIONS = "section, article, aside, nav, footer, dialog, [role='dialog'], [role='banner'], body > header";
  // Outside a <form>, the fields of one form are the ones inside the nearest box
  // that holds one of its buttons, or inside one of these.
  const BOUNDARY_TAGS = /^(DIALOG|HEADER|FOOTER|NAV|ASIDE)$/;
  const ADORNMENT_RE = /^([^\p{L}\p{N}]{1,2}|(clear|help|info|copy|what ?is|what's|need help|having trouble|trouble|not you|change|edit)\b.*)$/iu;
  const BOUNDARY_ROLES = /^(dialog|alertdialog|form|search|banner|contentinfo|navigation|complementary)$/;
  const OTHER_CONTROLS = 'textarea, input[type="radio"], input[type="file"]';
  const SUBMIT_MEMORY_KEY = "jobLoginAutofill.submitted";
  const SUBMIT_MEMORY_MS = 10 * 60 * 1000;
  // "Invalid email address or password", "The password you entered is incorrect", ...
  const LOGIN_FAILED_RE =
    /(invalid|incorrect|wrong|not (valid|correct|recogni[sz]ed)|unrecogni[sz]ed|do(es)?n.?t match|unable to (sign|log) ?in|could not (sign|log) ?in)[^.!]{0,80}(e-?mail|password|credential|login|user ?name|account)|(e-?mail|password|credentials?|user ?name)[^.!]{0,60}(invalid|incorrect|wrong|not (valid|correct|recogni[sz]ed))|(log ?in|sign ?in) (failed|unsuccessful)|account (might be|is) locked|does not correspond to a registered|not (a )?registered (user|account|candidate)|no (such )?(account|user) (found|exists|with)|(account|user)[^.!]{0,40}(not found|does ?n.?t exist|not exist)/i;
  // Without AI, any new text after a rejected login that sounds negative counts as "login failed".
  const FAILURE_HINT_RE = /\b(not|cannot|can.?t|unable|invalid|incorrect|wrong|error|fail(ed|ure)?|unknown|does ?n.?t|did ?n.?t|could ?n.?t|unsuccessful|no account|unrecogni[sz]ed)\b/i;
  // Pages with a ticking clock change their text every second: the AI is asked
  // at most this many times per sign-in, one question at a time.
  const MAX_AI_CHECKS = 3;
  const PAGE_TEXT_KEY = "jobLoginAutofill.textBeforeLogin";
  const LOGIN_SETTLE_MS = 1500;
  // Text that first appears later than this after our sign-in isn't the site's
  // answer to it, so it's never sent to the AI.
  const LOGIN_ANSWER_MS = 2 * 60 * 1000;
  const CREATE_LINK_RE = /^(create (an |a |your |new )?(account|profile)|register( now| here)?|sign ?up( now)?|new (user|candidate)|join( now)?)\b/i;
  const FALLBACK_STEP = "fallback:create-account";
  // Where BrassRing, SuccessFactors and Taleo Business Edition name the employer.
  const EMPLOYER_PARAMS = [[["brassring.com"], "partnerid"], [CAREER_PAGES_ONLY, "company"], [["tbe.taleo.net"], "org"]];
  // The code email can land a little before the code field renders.
  const CODE_LOOKBACK_MS = 2 * 60 * 1000;
  // When a page has more than one form to submit, the first of these goes first.
  const STEP_ORDER = ["code", "site", "signin", "email", "signup"];
  const HEADINGS = "h1, h2, h3, h4, legend, [role='heading']";
  // A box for the other side, not a job title such as "Staff Engineer".
  const EMPLOYER_RE = /^(for |i.?m an? )?(employers?|recruiters?|hiring (managers?|teams?)|staff)( (portal|area|access|account))?\W*$|\b(employer|recruiter|staff)s?['’]? (sign|log)[ -]?(in|on)\b/i;
  // Words that only an English page has.
  const ENGLISH_RE = /\b(the|and|your|you|already|forgot(ten)?|remember|welcome|create an?|first name|last name|e-?mail address|confirm password|sign up)\b|\b(sign|log)[ -](in|on)\b(?! (with|using|via|through))/i;
  const HAS_ACCOUNT_RE = /\b(existing|returning|registered|already)\b|\bwelcome back\b/i;

  let site = null;
  const firstField = new WeakMap(); // form -> the first of its fields, set on every tick
  const filled = new WeakMap(); // field -> how many times we filled it
  const handledControls = new WeakSet();
  const codes = new WeakMap(); // code input -> code fetched from Gmail
  const codeRequested = new WeakSet();
  const submittedSteps = new Set(); // one submit per step, so a failed login doesn't loop
  const submittedFields = new WeakMap(); // field -> the kinds of steps it was submitted in
  const pressed = new WeakSet(); // the buttons submitNow pressed
  let pending = null; // the one submit waiting for the page to settle: { root, key, timer }
  const verdicts = new Map(); // new page text (numbers masked) -> true/false/"pending", from the background AI check
  let aiChecks = { since: 0, count: 0, waiting: false }; // AI questions about the latest sign-in
  let known = null; // what was worked out about each form, kept during one tick

  // What a field's label, placeholder or aria-label says.
  function labelText(el) {
    const label = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    return [el.getAttribute("aria-label"), el.placeholder, label?.textContent, el.closest("label")?.textContent].filter(Boolean).join(" ");
  }

  // Everything a field says about itself, its id and name included. Many sites
  // put autocomplete="new-password" on any text box (a company, a country) just
  // to keep the browser's autofill out, so that says nothing.
  function describe(el) {
    const auto = (el.autocomplete || "").replace(/(new|current)-password/gi, "");
    return [el.id, el.name, auto, labelText(el)].filter(Boolean).join(" ");
  }

  // Does a text box ask for the password? One that also says email or user name
  // ("passwordLogin_username") asks for that, unless its label says password.
  function asksForPassword(el, text) {
    const says = (words) => PASSWORD_RE.test(words) && !/e-?mail|user.?name/i.test(words);
    return says(labelText(el)) || says(text) || PASS_NAME_RE.test(el.id) || PASS_NAME_RE.test(el.name);
  }

  // A masked box holds the password, unless it asks for a one-time code. Its
  // label counts first: Okta names its password box "credentials.passcode".
  function masksCode(el, text) {
    const label = labelText(el);
    if (/otp|one.?time|passcode/i.test(label)) return true;
    if (/password/i.test(label) || /(new|current)-password/.test(el.autocomplete)) return false;
    return /\bcode\b/i.test(label) || /otp|one.?time|verification|passcode/i.test(text);
  }

  function classify(el) {
    if (handledBySite(el)) return "site";
    const text = describe(el);
    if (el.tagName === "SELECT") return COUNTRY_RE.test(text) ? "country" : null;
    if (el.type === "password") return !masksCode(el, text) ? "password" : NOT_A_CODE_RE.test(text) ? null : "code";
    if (DATE_TYPES.test(el.type) || OTHER_EMAIL_RE.test(labelText(el))) return null;
    if (el.type === "email") return "email";
    const kind = textKind(el, text);
    // A number box takes a code or a phone number, not an email or a password.
    return el.type === "number" && !["code", "bareCode", "phone"].includes(kind) ? null : kind;
  }

  function textKind(el, text) {
    for (const [kind, re] of FIELD_RULES) {
      if (!(kind === "password" ? asksForPassword(el, text) : re.test(text))) continue;
      if (kind === "code") {
        // Not a verification code: left unknown, so it isn't filled and the form
        // isn't submitted. A separate area-code box isn't given the whole phone number.
        if (NOT_A_CODE_RE.test(text)) return PHONE_RE.test(text) && WITH_CODE_RE.test(text) ? "phone" : null;
        return VERIFY_CODE_RE.test(text) ? "code" : "bareCode";
      }
      // "Email or phone" is a sign-in name, not a phone number.
      if (kind === "phone" && /e-?mail|user.?name/i.test(text)) return "email";
      return kind;
    }
    if (el.type === "tel") return "phone";
    return null;
  }

  function valueFor(el, kind) {
    if (kind === "code") return codes.get(el);
    if (kind === "country") return countryOption(el)?.value;
    return {
      email: config.email,
      password: config.password,
      firstName: config.firstName,
      lastName: config.lastName,
      phone: config.phone,
    }[kind];
  }

  // Options look like "United States" or "United States (+1)"; prefer exact names
  // so "United States" doesn't pick "United States Minor Outlying Islands".
  function countryOption(select) {
    const want = (config.country || "").trim().toLowerCase();
    if (!want) return null;
    const options = [...select.options].map((o) => ({ o, text: o.textContent.trim().toLowerCase() }));
    const hit =
      options.find(({ text }) => text === want) ||
      options.find(({ text }) => text.startsWith(want + " (")) ||
      options.find(({ text }) => text.startsWith(want));
    return hit?.o || null;
  }

  function fill(el, value) {
    if (el.tagName === "SELECT") {
      el.value = value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      setReactValue(el, value);
    }
  }

  function visibleControls() {
    return [...document.querySelectorAll("input, select")].filter(
      (el) => !IGNORED_TYPES.test(el.type) && !HONEYPOT_RE.test(el.name + el.id) && isVisible(el)
    );
  }

  // The answer to one question about a form (or the page: document), worked out
  // once per tick. (Between ticks the page can change, so nothing is kept.)
  function once(question, root, work) {
    if (!known) return work();
    if (!known.has(question)) known.set(question, new Map());
    const answers = known.get(question);
    if (!answers.has(root)) answers.set(root, work());
    return answers.get(root);
  }

  // Switched off, by itself or with the <fieldset> around it.
  const isOff = (el) => el.matches(":disabled");

  // Whether el is inside root. (A field named "contains" hides root.contains.)
  const inside = (root, el) => Node.prototype.contains.call(root, el);

  const precedes = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  // How many of these come before el. They're in page order, so a page with
  // thousands doesn't have to compare each one.
  function countBefore(all, el) {
    let start = 0;
    for (let end = all.length; start < end; ) {
      const middle = (start + end) >> 1;
      if (precedes(all[middle], el)) start = middle + 1;
      else end = middle;
    }
    return start;
  }

  // An icon button's name is in its aria-label or title, not its (blank) text.
  function buttonText(b) {
    return ((b.textContent || "").trim() || (b.value || "").trim() || b.getAttribute("aria-label") || b.title || "").trim().replace(/\s+/g, " ");
  }

  // The buttons of a form: those in it, and those elsewhere on the page that
  // belong to it (form="login"). Switched-off ones count too, because many sites
  // keep Continue off until the email is typed; submitButton never presses one.
  const buttonsOf = (root) => once("buttons", root, () => [...root.querySelectorAll(BUTTONS), ...(buttonsElsewhere().get(root) || [])].filter(isVisible));

  const buttonsElsewhere = () =>
    once("buttons elsewhere", document, () => {
      const byForm = new Map();
      for (const b of document.querySelectorAll("button[form], input[form]")) {
        if (!b.form || inside(b.form, b) || !b.matches(BUTTONS)) continue;
        if (!byForm.has(b.form)) byForm.set(b.form, []);
        byForm.get(b.form).push(b);
      }
      return byForm;
    });

  // Those that can be pressed now, or all of them if none can.
  function readyFirst(buttons) {
    const ready = buttons.filter((b) => !isOff(b));
    return ready.length ? ready : buttons;
  }

  // The form's first button whose text matches re (and not `not`), preferring
  // one that can be pressed now, then real submit buttons. Older career sites
  // (Taleo, ...) use <input type="button"> for Login / Register. While the
  // form's own button is off, "Sign in with SSO" beside it doesn't stand in.
  function findSubmit(root, re = SUBMIT_TEXT_RE, not = null) {
    const usable = buttonsOf(root)
      .map((b) => ({ b, text: buttonText(b) }))
      .filter(({ text }) => text && ![SKIP_TEXT_RE, DANGER_TEXT_RE, NEWSLETTER_RE, NOT_SIGNIN_BUTTON_RE].some((no) => no.test(text)));
    const own = usable.filter(({ text }) => !OTHER_WAY_RE.test(text));
    const hasOwn = own.some(({ text }) => SUBMIT_TEXT_RE.test(text) || EMAIL_CODE_TEXT_RE.test(text)) || !!unlabeledSubmit(root);
    const buttons = readyFirst((hasOwn ? own : usable).filter(({ text }) => re.test(text) && !not?.test(text)).map(({ b }) => b));
    return buttons.find((b) => b.type === "submit") || buttons[0] || null;
  }

  // A <form>'s only submit button, when it has no text at all (an arrow icon).
  function unlabeledSubmit(root) {
    if (root.tagName !== "FORM") return null;
    const submits = readyFirst(buttonsOf(root).filter((b) => b.type === "submit"));
    return submits.length === 1 && !buttonText(submits[0]) ? submits[0] : null;
  }

  // A button that acts on a form: submits it, or deletes, pays, subscribes... A
  // switched-off one must say Sign in, Continue, Subscribe or the like: a Remove
  // or Update button beside a field is often off until that field is filled.
  function actionButton(b) {
    const text = buttonText(b);
    if (!text || SKIP_TEXT_RE.test(text) || verifyButton(b)) return false;
    return SUBMIT_TEXT_RE.test(text) || NEWSLETTER_RE.test(text) || (!isOff(b) && DANGER_TEXT_RE.test(text));
  }

  // Verify, Confirm, Done: next to an email or phone box, a helper of that box,
  // which still belongs to the form around it; next to a code box, its button.
  function verifyButton(b) {
    const text = buttonText(b);
    return /^verify\b/i.test(text) || CODE_STEP_TEXT_RE.test(text);
  }

  const asksForCode = (el) => /^(code|bareCode)$/.test(classify(el));

  // The code box this Verify is for: the field right before it, if it's one.
  function verifiedCode(b, controls = visibleControls()) {
    const field = verifyButton(b) ? controls[countBefore(controls, b) - 1] : null;
    return field && asksForCode(field) ? field : null;
  }

  // Any other button with a name ("Join", "Go"), except a field's own helpers
  // ("?", "x", Clear, Help, Need help?, Change).
  function otherButton(b) {
    const text = buttonText(b);
    return !!text && !SKIP_TEXT_RE.test(text) && !ADORNMENT_RE.test(text);
  }

  // Which form each field belongs to. In a <form>, the form itself, unless its
  // fields sit in separate boxes, each with its own button (a page-wide form
  // with a newsletter box in its header). Outside a <form>, the nearest box
  // around the field that holds a button of a form, or its own heading and
  // another named button (a "Get career tips" box with Join), or a dialog or
  // page region (header, footer, menu, sidebar), so a newsletter box isn't
  // lumped in with the sign-in form, and a help or clear button next to a
  // field doesn't split the sign-in form. A code box with its own Verify (one
  // that can be pressed) is a step of its own. Worked out once for all fields,
  // so big pages stay fast.
  function grouping(controls) {
    const holdsButton = new Set();
    const holdsVerify = new Set();
    const holdsOther = new Set();
    for (const b of document.querySelectorAll(BUTTONS)) {
      const holds = actionButton(b) ? holdsButton : isOff(b) ? null : verifiedCode(b, controls) ? holdsVerify : !verifyButton(b) && otherButton(b) ? holdsOther : null;
      if (!holds || !isVisible(b)) continue;
      for (let node = b.parentElement; node && !holds.has(node); node = node.parentElement) holds.add(node);
    }
    const holdsHeading = new Set();
    if (holdsOther.size) {
      for (const h of document.querySelectorAll(HEADINGS)) {
        if (!isVisible(h)) continue;
        for (let node = h.parentElement; node && !holdsHeading.has(node); node = node.parentElement) holdsHeading.add(node);
      }
    }
    const boxOf = (el) => {
      const top = el.form || document.body;
      const code = holdsVerify.size > 0 && asksForCode(el);
      for (let node = el.parentElement; node && node !== top && node !== document.documentElement; node = node.parentElement) {
        if (holdsButton.has(node) || (code && holdsVerify.has(node)) || BOUNDARY_TAGS.test(node.tagName) || BOUNDARY_ROLES.test(node.getAttribute("role") || "")) return node;
        if (!el.form && holdsOther.has(node) && holdsHeading.has(node)) return node;
      }
      return top;
    };
    const boxes = new Map();
    const boxesInForm = new Map(); // form -> the boxes its fields are in
    for (const el of controls) {
      const box = boxOf(el);
      boxes.set(el, box);
      if (!el.form) continue;
      if (!boxesInForm.has(el.form)) boxesInForm.set(el.form, new Set());
      boxesInForm.get(el.form).add(box);
    }
    for (const [form, parts] of boxesInForm) if (parts.size > 1) joinEmail(form, controls.filter((el) => el.form === form), boxes);
    return (el) => (el.form && boxesInForm.get(el.form)?.size === 1 ? el.form : boxes.get(el) ?? boxOf(el));
  }

  // A <form> with its email in one box, next to a Next or Continue button (a
  // stepper), and its password in another is still one form.
  function joinEmail(form, controls, boxes) {
    const parts = new Map();
    for (const el of controls) parts.set(boxes.get(el), [...(parts.get(boxes.get(el)) || []), el]);
    const kinds = new Map([...parts].map(([box, els]) => [box, els.map(classify)]));
    const secret = [...parts.keys()].filter((box) => kinds.get(box).includes("password"));
    const stepper = (box) => buttonsOf(box).some(actionButton) && buttonsOf(box).filter(actionButton).every((b) => /^(next|continue|proceed)\b/i.test(buttonText(b)));
    for (const [box, els] of parts) firstField.set(box, els[0]); // headingOf needs it
    const lone = [...parts.keys()].filter((box) => String(kinds.get(box)) === "email" && stepper(box) && !box.closest(LANDMARKS) && !NEWSLETTER_RE.test(headingOf(box)));
    if (secret.length !== 1 || lone.length !== 1 || kinds.get(secret[0]).includes("email")) return;
    for (const el of [...parts.get(secret[0]), ...parts.get(lone[0])]) boxes.set(el, form);
  }

  const headingWords = (h) => h.textContent.trim().slice(0, 200);
  // "Already registered? Sign in", where "Sign in" is a link: it says where else
  // to go, not what the form under it is.
  function pointsElsewhere(h) {
    const link = [...h.querySelectorAll("a[href]")].find((a) => SIGNIN_WORDS_RE.test(a.textContent) || SIGNIN_ABROAD_WORDS_RE.test(a.textContent));
    const rest = link ? h.textContent.replace(link.textContent, "").trim() : "";
    return /\b(existing|returning|registered|already|have an account)\b/i.test(rest) || HAS_ACCOUNT_ABROAD_RE.test(rest);
  }
  const pageHeadings = () => once("page headings", document, () => [...document.querySelectorAll(HEADINGS)].filter((h) => isVisible(h) && !pointsElsewhere(h)));

  const mainAround = (el) => el.closest("main, [role='main']");

  // The page's headings before a form, and those inside it.
  const headingsAround = (root) =>
    once("headings around", root, () => {
      const all = pageHeadings();
      const start = countBefore(all, root);
      let end = start;
      while (end < all.length && inside(root, all[end])) end++;
      return { before: all.slice(0, start), own: all.slice(start, end) };
    });

  // The heading over a form: the first one inside it and over its fields, or
  // else the nearest one before it in the boxes just around it (but not the
  // <main> part's, for a form outside that). One under its fields ("Need help
  // signing in?") is about something else.
  const headingOf = (root) =>
    once("heading", root, () => {
      const field = firstField.get(root);
      const { before, own } = headingsAround(root);
      const over = own.find((h) => !field || precedes(h, field));
      if (over || root === document.body) return over ? headingWords(over) : "";
      let node = root.parentElement;
      for (let up = 0; node && up < 3; up++, node = node.parentElement) {
        for (let i = before.length - 1; i >= 0 && inside(node, before[i]); i--) {
          const main = mainAround(before[i]);
          if (!main || inside(main, root)) return headingWords(before[i]);
        }
        if (node === document.body) break;
      }
      return "";
    });

  // Every heading inside the form, the last one before it anywhere on the page,
  // and the page's main one over that ("Create an account", then "What's your
  // email?"), unless those near the form say it's for people with an account.
  const allHeadings = (root) =>
    once("all headings", root, () => {
      const { before, own } = headingsAround(root);
      const near = [...own, ...before.slice(-1)].map(headingWords);
      const main = before.filter((h) => h.tagName === "H1").pop();
      return main && !near.some((t) => HAS_ACCOUNT_RE.test(t) || SIGNIN_WORDS_RE.test(t)) ? [...near, headingWords(main)] : near;
    });

  // The start of a form's own text; "" when its fields are in no box of their own.
  function boxText(root) {
    return root === document.body ? "" : root.textContent.trim().slice(0, 1000);
  }

  // A form's own text with the words right beside it: "New roles in your inbox".
  const textAround = (root) =>
    once("around", root, () => {
      if (root === document.body) return "";
      const own = root.textContent.trim().length;
      let node = root;
      while (node.parentElement && node.parentElement !== document.body && node.textContent.trim().length === own) node = node.parentElement;
      return node.textContent.trim().slice(0, 1000);
    });

  // Outside the page's main content: in its header, footer, menus or sidebars,
  // or beside its <main> part.
  function besideMain(root) {
    if (root.closest(LANDMARKS) || root.closest("[class*='footer' i], [id*='footer' i]")) return true;
    return !mainAround(root) && pageHas("main, [role='main']");
  }

  // Is the heading over a form another box's, one with buttons of its own ("Sign
  // in" over Google and LinkedIn, beside a news box)?
  function headingElsewhere(root) {
    const { before, own } = headingsAround(root);
    if (own.length || !before.length) return false;
    for (let box = before[before.length - 1].parentElement; box && !box.contains(root); box = box.parentElement) if (buttonsOf(box).length) return true;
    return false;
  }

  // Does the page show one of these?
  const pageHas = (selector) => once(selector, document, () => [...document.querySelectorAll(selector)].some(isVisible));

  // "/candidateLogin/sign_in.jsf" -> "candidate Login sign in jsf"
  function pathWords() {
    return location.pathname.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[/_.\-]+/g, " ");
  }

  // The parts of a title, heading or address that are just "Sign in" in another
  // language: "Anmelden | Acme Karriere", "connexion.html".
  const signInParts = (text) =>
    text
      .split(/[|/–—·•:]|\s-\s/)
      .map((part) => part.replace(/^[\s\p{P}\p{S}]+/u, "").trim().replace(/\.\w{2,5}$/, "").replace(/[-_]+/g, " "))
      .filter((part) => SIGNIN_ABROAD_RE.test(part));

  // The end of the address: "/fr/connexion/aide" isn't the sign-in page.
  const lastPathPart = () => location.pathname.split("/").filter(Boolean).pop() || "";

  const pageWords = (root) => [pathWords(), document.title, ...allHeadings(root)];

  // Does one of these texts say sign in in another language? "Anmelden" and
  // "Aanmelden" alone don't, if the button says the same or the page is about an
  // event: they also mean subscribe and register.
  function saysSignInAbroad(root, button, texts) {
    const parts = texts.flatMap(signInParts);
    if (!parts.length || pageWords(root).some((t) => NEWSLETTER_RE.test(t) || NEWS_ABROAD_RE.test(t))) return false;
    if (parts.some((part) => !EITHER_RE.test(part))) return true;
    return !(button && EITHER_RE.test(buttonText(button))) && !pageWords(root).some((t) => EVENT_RE.test(t) || EVENT_ABROAD_RE.test(t));
  }

  // Is this form in English? Then the words for other languages mean nothing
  // here: "Cambia", "Skift" and "SANS" are employers, not "change" and "without".
  const inEnglish = (root) =>
    once("english", root, () => {
      if (!/^(en\b|$)/i.test(document.documentElement.lang)) return false;
      const labels = [...root.querySelectorAll("input")].filter(isVisible).map(labelText);
      return ENGLISH_RE.test([document.title, ...allHeadings(root), ...buttonsOf(root).map(buttonText), ...labels, boxText(root)].join(" | "));
    });

  // What a text in another language is about: "in" (signing in, or people with
  // an account: "Déjà inscrit ?"), "up" (creating one) or "". One that says both
  // ("Anmelden oder registrieren") is a sign-in, unless it's about signing up
  // first ("Registrati e accedi alle offerte", "Cadastre-se já").
  function aboutAbroad(root, text) {
    if (inEnglish(root)) return "";
    const words = text.replace(PURPOSE_RE, "");
    if (SIGNIN_WORDS_RE.test(words)) return "in";
    const at = (re) => words.search(re);
    const [up, signin, account] = [CREATE_ABROAD_RE, SIGNIN_ABROAD_WORDS_RE, HAS_ACCOUNT_ABROAD_RE].map(at);
    if (up < 0) return signin < 0 && account < 0 ? "" : "in";
    if (signin >= 0) return up < signin && /\s(y|e|et|und|en|och|og|i|и)\s+$/iu.test(words.slice(0, signin)) ? "up" : "in";
    return account >= 0 && account < up ? "in" : "up";
  }

  // Does a title or heading in another language say this form deletes or changes
  // an account? Not "Accede para actualizar tu perfil" (a sign-in) or "¿Cambiar
  // de trabajo? Crea tu cuenta".
  function dangerAbroad(root, text) {
    if (inEnglish(root)) return false;
    return text.split(/[|:·•–—]|\s-\s/).some((part) => {
      const danger = part.search(DANGER_HEADING_ABROAD_RE), signin = part.search(SIGNIN_ABROAD_WORDS_RE);
      return danger >= 0 && !CREATE_ACCOUNT_ABROAD_RE.test(part) && (signin < 0 || signin > danger);
    });
  }

  // Does the nearest heading over a form that says anything, or else the title,
  // say it's for guests ("Postuler sans créer de compte")?
  function guestAbroad(root) {
    const any = once("guests", document, () => [document.title, ...pageHeadings().map(headingWords)].some((t) => GUEST_ABROAD_RE.test(t)));
    if (!any || inEnglish(root)) return false;
    const said = headingOver(root, (t) => GUEST_ABROAD_RE.test(t) || aboutAbroad(root, t) !== "");
    return GUEST_ABROAD_RE.test(said || document.title);
  }

  // Does the form's own button or heading say sign in or log in? ("Authentication
  // screen. Enter your email address." is Oracle's sign-in.)
  function saysSignInItself(root, button) {
    const heading = headingOf(root);
    const text = button ? buttonText(button) : "";
    if (SIGNIN_BUTTON_RE.test(text) || (EMAIL_CODE_TEXT_RE.test(text) && SIGNIN_WORDS_RE.test(text))) return true;
    return SIGNIN_WORDS_RE.test(heading) || /\bauthentication\b/i.test(heading) || saysSignInAbroad(root, button, [heading]);
  }

  // Does the page say sign in or log in? A form in the site's header, footer,
  // menu or sidebar must say so itself: the page's address and title are about
  // the main form.
  function saysSignIn(root, button) {
    if (saysSignInItself(root, button)) return true;
    if (root.closest(LANDMARKS)) return false;
    if (SIGNIN_WORDS_RE.test(`${pathWords()} ${document.title}`) || AUTH_PATH_RE.test(location.pathname)) return true;
    // An English button isn't on a French page: "Data Analyst | Connexion", Continue.
    if (button && (SUBMIT_TEXT_RE.test(buttonText(button)) || EMAIL_CODE_TEXT_RE.test(buttonText(button)))) return false;
    return saysSignInAbroad(root, button, [document.title, lastPathPart()]);
  }

  // Does the page or form say create an account, register or sign up? Text
  // that also says sign in ("Sign in or create an account") doesn't count.
  function saysCreate(root, re = CREATE_WORDS_RE) {
    return [pathWords(), document.title, ...allHeadings(root)].some((t) => re.test(t) && !SIGNIN_WORDS_RE.test(t));
  }

  // Is this page just for signing up, by the end of its address or a part of its
  // title ("/sign-up", "Register | Acme"), without its title or headings saying
  // more about it ("Register your product")? Not an event's or a newsletter's.
  function plainSignUp(root) {
    const parts = document.title.split(/[|–—·•:]|\s-\s/);
    const headings = allHeadings(root);
    if ([pathWords(), document.title, ...headings].some((t) => EVENT_RE.test(t) || NEWSLETTER_RE.test(t))) return false;
    if ([...parts, ...headings].some((t) => CREATE_WORDS_RE.test(t) && !PLAIN_SIGNUP_RE.test(t))) return false;
    return [lastPathPart().replace(/\.\w{2,5}$/, "").replace(/[-_]+/g, " "), ...parts].some((t) => PLAIN_SIGNUP_RE.test(t));
  }

  // The nearest heading over a form's fields that passes a test: one outside
  // other sections, menus and sidebars, or the page's main one.
  function headingOver(root, test) {
    const field = firstField.get(root);
    const { before, own } = headingsAround(root);
    const over = (h) => precedes(h, field) && ((h.tagName === "H1" && !h.closest(LANDMARKS)) || inside(h.closest(SECTIONS) || document.body, field));
    const headings = [...before, ...own].reverse();
    const found = headings.find((h) => test(headingWords(h)) && over(h));
    return found ? headingWords(found) : "";
  }

  // Whether an email-first step starts a sign-up: the page's address or title
  // says so, or else the nearest heading over it that says either thing ("Step 1
  // of 3" says neither).
  function startsSignUp(root, button) {
    if ([pathWords(), document.title].some((t) => (CREATE_WORDS_RE.test(t) && !SIGNIN_WORDS_RE.test(t)) || aboutAbroad(root, t) === "up")) return true;
    const has = (t) => SIGNIN_WORDS_RE.test(t) || HAS_ACCOUNT_RE.test(t) || aboutAbroad(root, t) === "in";
    const said = headingOver(root, (t) => has(t) || CREATE_WORDS_RE.test(t) || /\bjoin\b/i.test(t) || aboutAbroad(root, t) === "up");
    return said ? !has(said) : !saysSignIn(root, button);
  }

  // Is this <form> a sign-up in another language? Its button says so
  // ("Registrieren"), or says neither (Weiter; Dutch Aanmelden can mean both) and
  // the nearest heading that says either thing, or else the title or address, does.
  const signsUpAbroad = (root) =>
    once("signs up abroad", root, () => {
      if (root.tagName !== "FORM") return false;
      const texts = buttonsOf(root).filter((b) => b.type === "submit").map(buttonText).filter(Boolean);
      if (!texts.length || texts.some((t) => SUBMIT_TEXT_RE.test(t) || (SIGNIN_ABROAD_WORDS_RE.test(t) && !/^aanmeld/i.test(t)))) return false;
      if (texts.some((t) => CREATE_ABROAD_RE.test(t) && !PASSWORD_ABROAD_RE.test(t))) return true;
      const said = headingOver(root, (t) => HAS_ACCOUNT_RE.test(t) || aboutAbroad(root, t) !== "");
      if (said) return aboutAbroad(root, said) === "up";
      return [pathWords(), document.title].some((t) => aboutAbroad(root, t) === "up");
    });

  // Whether pressing this button submits the <form> it sits in.
  function submitsForm(root, button) {
    return root.tagName === "FORM" && (button.tagName === "BUTTON" || button.tagName === "INPUT") && button.type === "submit";
  }

  function clickSiteButtons() {
    for (const sel of site?.buttons?.() || []) {
      const btn = document.querySelector(sel);
      if (btn && isVisible(btn) && !handledControls.has(btn)) {
        handledControls.add(btn);
        btn.click();
      }
    }
  }

  // Ask the background worker to watch Gmail for the code, then re-run.
  function requestCode(el) {
    if (!config.autoCode || codeRequested.has(el)) return;
    codeRequested.add(el);
    sendToBackground(
      { type: "getCode", since: Date.now() - CODE_LOOKBACK_MS, from: site?.codeFrom || "" },
      (res) => {
        // Gmail, the extension or this site may have been turned off while the worker was waiting.
        if (!res?.code || !config.autoCode || !stillOn()) return;
        codes.set(el, res.code);
        tick(site);
      }
    );
  }

  // Inputs alone don't show the whole form: questions are often radio buttons
  // or text areas (unknown dropdowns are caught as unknown fields), and a form
  // with those isn't a login step.
  function hasOtherControls(root) {
    return [...root.querySelectorAll(OTHER_CONTROLS)].some((el) => isVisible(el) && !handledBySite(el));
  }

  function handledBySite(el) {
    const selectors = [...(site?.checkboxes?.() || []), ...(site?.selects?.() || []).map((s) => s.selector)];
    return selectors.some((sel) => el.matches(sel));
  }

  // Site files can name dropdowns to set, e.g. a required consent choice.
  function chooseSiteSelects() {
    for (const { selector, option } of site?.selects?.() || []) {
      const select = document.querySelector(selector);
      if (!select || !isVisible(select) || select.value || handledControls.has(select)) continue;
      const choice = [...select.options].find((o) => option.test(o.textContent));
      if (!choice) continue;
      handledControls.add(select);
      fill(select, choice.value);
    }
  }

  // submittedSteps is lost when the page reloads, and a page that reloads after
  // a failed submit would then be submitted again forever. Remember submits for
  // this tab in sessionStorage too, and with the worker (config.submits, which
  // came with the login), for sites that empty or block their session storage.
  function submitMemory() {
    try {
      return { ...config.submits, ...JSON.parse(sessionStorage.getItem(SUBMIT_MEMORY_KEY) || "{}") };
    } catch {
      return { ...config.submits };
    }
  }

  // The employer this page's address names, on a hiring system that has one
  // address for all employers but separate accounts for each; else "".
  function employerInAddress() {
    const param = EMPLOYER_PARAMS.find(([hosts]) => hostMatches(location.hostname, hosts))?.[1];
    const name = param && new URLSearchParams(location.search.toLowerCase()).get(param);
    return name ? encodeURIComponent(name.slice(0, 40)) : "";
  }

  // The notes from the last minutes, like "step:signin:email,password" or
  // "step:signin:email,password@acme". One about another employer's page doesn't
  // count here; one from a page that named no employer does.
  function recentNotes() {
    const here = employerInAddress();
    return Object.entries(submitMemory())
      .map(([note, at]) => ({ key: note.split("@")[0], employer: note.split("@")[1], at }))
      .filter(({ employer, at }) => Date.now() - at < SUBMIT_MEMORY_MS && (!employer || !here || employer === here));
  }

  function alreadySubmitted(key) {
    return recentNotes().some((note) => note.key === key);
  }

  function rememberSubmit(key) {
    const employer = employerInAddress();
    const note = employer ? `${key}@${employer}` : key;
    config.submits = { ...submitMemory(), [note]: Date.now() };
    sendToBackground({ type: "submitted", step: note, around: SITE_AROUND }, () => {});
    try {
      sessionStorage.setItem(SUBMIT_MEMORY_KEY, JSON.stringify(config.submits));
    } catch {}
  }

  // The steps this extension submitted on this site (this tab) lately.
  function recentSubmits() {
    return recentNotes()
      .filter(({ key }) => key.startsWith("step:"))
      .map(({ key, at }) => {
        const [, step = "", kinds = ""] = key.split(":");
        return { step, kinds: kinds.split(","), at };
      });
  }

  // Did this extension submit a step lately, optionally one with a field of this kind?
  function justSubmitted(kind) {
    return recentSubmits().some((s) => !kind || s.kinds.includes(kind));
  }

  // ...a step that asked only for the email (and maybe names), not a password?
  function justSubmittedEmailStep() {
    return recentSubmits().some((s) => s.kinds.includes("email") && !s.kinds.includes("password"));
  }

  function lastLoginAt() {
    return Math.max(0, ...recentSubmits().filter((s) => s.kinds.includes("password")).map((s) => s.at));
  }

  function triedLoginRecently() {
    return Date.now() - lastLoginAt() < SUBMIT_MEMORY_MS;
  }

  // What the page says, line by line. Saved when we submit a sign-in so we can
  // tell afterwards which text is new: the site's answer to that sign-in.
  function pageLines() {
    return document.body.innerText
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length >= 3 && l.length <= 400);
  }

  function rememberPageText() {
    try {
      sessionStorage.setItem(PAGE_TEXT_KEY, JSON.stringify(pageLines().slice(0, 400)));
    } catch {}
  }

  function newPageText() {
    let before;
    try {
      before = new Set(JSON.parse(sessionStorage.getItem(PAGE_TEXT_KEY) || "[]"));
    } catch {
      before = new Set();
    }
    return [...new Set(pageLines())].filter((l) => !before.has(l)).join("\n").slice(0, 1500);
  }

  // Did the site reject our sign-in in a way that means "no account yet"? Only
  // text that appeared after the sign-in counts: login pages often say "Not a
  // registered user yet?" all the time. Known wordings are matched directly;
  // anything else goes to the AI (a few times per sign-in at most), or, without
  // it, a keyword check. Returns true, false, or null while the AI is still thinking.
  function loginFailed() {
    const since = lastLoginAt();
    if (Date.now() - since < LOGIN_SETTLE_MS) return false; // the site hasn't answered yet
    const text = newPageText();
    if (!text) return false;
    if (LOGIN_FAILED_RE.test(text)) return true;
    // A countdown or a rotating tip changes only its numbers: the same answer.
    const key = text.replace(/\d+/g, "#");
    if (verdicts.has(key)) {
      const verdict = verdicts.get(key);
      return verdict === "pending" ? null : verdict;
    }
    if (Date.now() - since > LOGIN_ANSWER_MS) return false;
    if (aiChecks.since !== since) aiChecks = { since, count: 0, waiting: false };
    if (aiChecks.waiting) return null;
    if (aiChecks.count >= MAX_AI_CHECKS) return FAILURE_HINT_RE.test(text);
    const check = aiChecks;
    check.count++;
    check.waiting = true;
    verdicts.set(key, "pending");
    sendToBackground({ type: "judgeLoginError", text }, (res) => {
      check.waiting = false;
      const verdict = typeof res?.failed === "boolean" ? res.failed : FAILURE_HINT_RE.test(text);
      verdicts.set(key, verdict);
      if (verdict && stillOn()) tick(site);
    });
    return null;
  }

  function createLink(el) {
    const text = buttonText(el);
    return text.length <= 40 && CREATE_LINK_RE.test(text) && !SKIP_TEXT_RE.test(text) && !NEWSLETTER_RE.test(text) && !DANGER_TEXT_RE.test(text);
  }

  // After our sign-in is rejected ("Invalid email address or password"), the
  // account probably doesn't exist yet: click the page's "Create an account"
  // link once. In "Always create account" mode, do that before signing in.
  // Only on a page whose one password box is a sign-in form's, and only with
  // automatic submitting on (see tick). Returns true if it clicked.
  function fallBackToCreateAccount(forms) {
    if (config.mode === "signin" || site?.noCreateFallback || alreadySubmitted(FALLBACK_STEP)) return false;
    const passwords = [...document.querySelectorAll('input[type="password"]')].filter(isVisible);
    if (passwords.length !== 1) return false; // sign-up forms have two
    if (!forms.some((f) => f.step === "signin" && f.fields.some((x) => x.el === passwords[0]))) return false;
    const link = [...document.querySelectorAll(`a, ${BUTTONS}`)].find((el) => isVisible(el) && createLink(el));
    if (!link) return false;
    if (config.mode !== "create" && !(triedLoginRecently() && loginFailed())) return false;
    rememberSubmit(FALLBACK_STEP);
    link.click();
    return true;
  }

  function tickSiteCheckboxes() {
    for (const sel of site?.checkboxes?.() || []) {
      const box = document.querySelector(sel);
      if (box && isVisible(box) && !box.checked && !handledControls.has(box)) {
        handledControls.add(box);
        box.click();
      }
    }
  }

  // Forms that are never a sign-in: anything on a checkout, cart or settings
  // page, and forms under a delete, change, reset or newsletter heading or with
  // a Delete, Pay or Subscribe button, unless the form has a Sign in button.
  function notALogin(root) {
    const heading = headingOf(root);
    if (SHOP_PATH_RE.test(location.pathname) || SHOP_WORDS_RE.test(document.title) || SHOP_WORDS_RE.test(heading)) return true;
    if (SETTINGS_PATH_RE.test(location.pathname) || SETTINGS_RE.test(document.title)) return true;
    if (findSubmit(root, SIGNIN_BUTTON_RE)) return false;
    if (SETTINGS_RE.test(heading) || (DANGER_HEADING_RE.test(heading) && !SIGNIN_WORDS_RE.test(heading))) return true;
    if ([document.title, ...allHeadings(root)].some((t) => dangerAbroad(root, t))) return true;
    // A Remove, Update or Checkout next to the form's own button says nothing
    // about the form while it's switched off (no photo to remove yet, an empty
    // cart), nor beside Create account if it submits nothing (it removes the
    // resume). Delete my account does, even while it's off.
    const others = buttonsOf(root).filter((b) => DANGER_TEXT_RE.test(buttonText(b)) || NEWSLETTER_RE.test(buttonText(b)));
    const creates = findSubmit(root, CREATE_BUTTON_RE);
    return others.some((b) => CLOSE_ACCOUNT_RE.test(buttonText(b)) || (!isOff(b) && (b.type === "submit" || !creates))) || (others.length > 0 && !findSubmit(root));
  }

  // The button of a first step that asks only for the email: Continue, Next or
  // Sign in, else one that asks for an emailed code or link, or just says Send
  // where the words around it promise one or the heading says Sign in. While
  // Sign in is off, the code button comes first: that code may be what Sign in
  // waits for. (A Continue that is off waits for something else, such as a
  // CAPTCHA.)
  function emailButton(root) {
    const step = findSubmit(root, EMAIL_STEP_TEXT_RE);
    const promised = /\b(code|link)\b/i.test(textAround(root)) || SIGNIN_WORDS_RE.test(headingOf(root));
    const code = findSubmit(root, EMAIL_CODE_TEXT_RE) || (promised && findSubmit(root, /^send$/i)) || null;
    if (step && code && isOff(step) && !isOff(code) && SIGNIN_BUTTON_RE.test(buttonText(step))) return code;
    return step || code;
  }

  // ...or a <form>'s only submit button, without text or in another language.
  const emailStepButton = (root) => emailButton(root) || unlabeledSubmit(root) || onlySubmit(root, "email");

  // Whether a lone email box is such a first step. It must have that button (or
  // be a <form> with one, unlabeled button), the page or form must say sign in
  // or log in (or, outside the site's header, footer and menus, create an
  // account, or just Sign up), and it mustn't be a newsletter, a guest's step or
  // an offer, or sit next to a sign-in form that already has the password box.
  function emailStep(root) {
    const button = emailStepButton(root);
    if (!button) return false;
    const text = buttonText(button);
    const heading = headingOf(root);
    const around = textAround(root);
    const says = (re) => re.test(heading) || re.test(around);
    if (OFFER_RE.test(around) && !says(SIGNIN_WORDS_RE) && !says(CREATE_ACCOUNT_WORDS_RE)) return false;
    if ([NEWSLETTER_RE, NEWS_ABROAD_RE, OTHER_BOX_RE].some((re) => re.test(heading)) && !SIGNIN_WORDS_RE.test(`${heading} ${text}`)) return false;
    if (guestAbroad(root)) return false;
    // Beside the main content, or under another box's heading, a button without
    // text says nothing, so the words around it must ("or use your email").
    if (!text && besideMain(root) && !saysSignInItself(root, null) && !says(SIGNIN_WORDS_RE)) return false;
    if (!text && headingElsewhere(root) && !SIGNIN_WORDS_RE.test(around) && !/^\W*or\b|\b(use|with|via|by)( your| an)? e-?mail\b/i.test(around)) return false;
    if (pageHas('input[type="password"]')) return false; // another form's
    if (saysSignIn(root, button)) return true;
    if (root.closest(LANDMARKS)) return false;
    if (saysCreate(root, CREATE_ACCOUNT_WORDS_RE) || (emailButton(root) && plainSignUp(root))) return true;
    const words = pageWords(root);
    if (!NEXT_ABROAD_RE.test(text) || words.some((t) => NEWS_ABROAD_RE.test(t) || EVENT_ABROAD_RE.test(t))) return false;
    return words.some((t) => CREATE_ACCOUNT_ABROAD_RE.test(t)) || plainSignUp(root);
  }

  // What kind of step a form is ("signin", "signup", "code", "email", "site"),
  // or null to leave it alone.
  function stepOf(root, fields) {
    const count = (kind) => fields.filter((f) => f.kind === kind).length;
    const has = (kind) => count(kind) > 0;
    // Only forms with a password, a code or a lone email box can be a step,
    // apart from the ones a site's own file knows (Amazon's name step).
    if (!has("password") && !has("code") && !has("bareCode") && !(fields.length === 1 && has("email")) && !site?.loginStep) return null;
    if (notALogin(root)) return null;
    const passwords = count("password");
    const signinButton = findSubmit(root, SIGNIN_BUTTON_RE);
    const createButton = findSubmit(root, CREATE_BUTTON_RE);
    // The page's title can hold a job title; the form's own Sign in button knows better.
    if (FORGOT_PATH_RE.test(location.pathname) || (FORGOT_RE.test(document.title) && !signinButton && !createButton)) return null;
    // "Forgot your password?" can also be a heading inside the sign-in form.
    if (FORGOT_RE.test(headingOf(root)) && !(passwords === 1 && signinButton)) return null;
    if (passwords !== 1 && !inEnglish(root) && [pathWords(), document.title, headingOf(root)].some((t) => FORGOT_ABROAD_RE.test(t))) return null;
    if (site?.loginStep?.(root)) return "site";
    // Three password boxes, or one labelled as the current password: an account-settings form.
    if (passwords > 2 || fields.some((f) => f.kind === "password" && CURRENT_PASSWORD_RE.test(labelText(f.el)))) return null;
    // "New email address": a form that changes the account's login.
    if (fields.some((f) => f.kind === "email" && NEW_LOGIN_RE.test(labelText(f.el))) && !createButton && !saysCreate(root)) return null;
    if (passwords === 2) {
      // A new password and its confirmation: a sign-up form only next to an
      // name, under Create-account wording, or, unless it's labelled as the new
      // password, next to an email or right after our own email step. Otherwise
      // it's a password reset.
      if (has("firstName") || has("lastName") || createButton || saysCreate(root) || signsUpAbroad(root)) return "signup";
      if (fields.some((f) => f.kind === "password" && (/\bnew password\b/i.test(labelText(f.el)) || NEW_PASSWORD_ABROAD_RE.test(labelText(f.el))))) return null;
      return has("email") || justSubmittedEmailStep() ? "signup" : null;
    }
    if (passwords === 1) {
      // One password: a sign-up form when its button says Create account (and
      // none says Sign in), or the page says create an account and no button
      // says otherwise. A Log in button that can't submit the <form> whose own
      // submit button says Create account ("Already a member? Log in") only
      // switches to the sign-in form, unless the page says sign in.
      const create = saysCreate(root) || (!signinButton && !createButton && signsUpAbroad(root));
      const switchOnly = signinButton && createButton && submitsForm(root, createButton) && !submitsForm(root, signinButton) && !saysSignIn(root, null);
      // A Create account button that is off while another one can be pressed (new
      // accounts are closed, terms to tick first) doesn't make it a sign-up form
      // by itself.
      const other = findSubmit(root, SUBMIT_TEXT_RE, CREATE_BUTTON_RE);
      const createOff = createButton && isOff(createButton) && other && !isOff(other) && !SIGNUP_KINDS.some(has);
      if ((createButton && !createOff && (!signinButton || switchOnly)) || (create && (createButton || !signinButton))) return "signup";
      // Name or phone next to one password, under no such wording: a checkout or
      // profile form. In another language it can be wording we don't know: there,
      // a name and an email that are still empty mean a sign-up.
      if (SIGNUP_KINDS.some(has)) {
        const mine = fields.filter((f) => ["firstName", "lastName", "email"].includes(f.kind));
        return !signinButton && !inEnglish(root) && has("email") && mine.length > 1 && mine.every((f) => !f.el.value || filled.has(f.el)) ? "signup" : null;
      }
      // A password box alone: right after our email step, or on a sign-in page.
      if (!has("email") && !justSubmitted("email") && !saysSignIn(root, signinButton)) return null;
      return "signin";
    }
    if (has("code")) return "code";
    if (count("bareCode") === 1 && fields.every((f) => f.kind === "bareCode" || f.kind === "email") && (justSubmitted() || EMAILED_CODE_RE.test(`${headingOf(root)} ${boxText(root)}`))) return "code";
    if (fields.length === 1 && has("email") && emailStep(root)) return "email";
    return null;
  }

  // A <form>'s own submit button when it doesn't say in English what it does:
  // the only one that fits this step ("Weiter" under an email, "Connexion"), or
  // else one whose words aren't in any of the lists ("Go", "Los geht's").
  function onlySubmit(root, step) {
    if (root.tagName !== "FORM") return null;
    const submits = buttonsOf(root).filter((b) => b.type === "submit" && !SKIP_TEXT_RE.test(buttonText(b)));
    const fitting = submits.filter((b) => fitsStep(root, buttonText(b), step));
    const possible = fitting.length ? fitting : submits.filter((b) => couldFit(root, buttonText(b), step));
    return possible.length === 1 || !inEnglish(root) ? possible[0] || null : null;
  }

  const createsAccount = (text) => CREATE_WORDS_RE.test(text) || CREATE_ABROAD_RE.test(text);
  const signsInAbroad = (text) => SIGNIN_ABROAD_WORDS_RE.test(text) && !OTHER_WAY_ABROAD_RE.test(text);

  // Is a button with this text for something else (delete, save, buy, back...)?
  function otherTask(root, text, step) {
    if ([DANGER_TEXT_RE, NEWSLETTER_RE, NEWS_ABROAD_RE, NOT_SIGNIN_BUTTON_RE, OTHER_TASK_RE].some((no) => no.test(text))) return true;
    // ("Send" is also Danish and Norwegian for Submit.)
    const send = /^send( inn)?\W*$/i.test(text) && (step === "code" || !inEnglish(root));
    if (SIGNUP_TASK_RE.test(text) && !send && !(step === "signup" && saysCreate(root))) return true;
    return [OTHER_TASK_ABROAD_RE, FORGOT_ABROAD_RE, GUEST_ABROAD_RE].some((no) => no.test(text));
  }

  // Does a button with this text submit this step?
  function fitsStep(root, text, step) {
    if (!text || otherTask(root, text, step)) return false;
    if (step === "site" || NEXT_ABROAD_RE.test(text)) return true;
    if (step === "email") return SIGNIN_ABROAD_RE.test(text);
    if (step === "code") return signsInAbroad(text) || CONFIRM_ABROAD_WORDS_RE.test(text) || SEND_ABROAD_RE.test(text);
    if (CONFIRM_ABROAD_RE.test(text) || SEND_ABROAD_RE.test(text)) return true;
    return step === "signup" ? createsAccount(text) : signsInAbroad(text);
  }

  // May a button whose words we don't know submit this step? In English only
  // where the page says what the form is for. In another language the lists can't
  // hold every word, so there the form's first button that isn't for something
  // else does, as when you press Enter.
  function couldFit(root, text, step) {
    if (!text || otherTask(root, text, step)) return false;
    const english = inEnglish(root);
    if (step === "email") return !english && saysSignIn(root, null);
    if (step === "code") return true;
    if (step === "signup") return !english || saysCreate(root) || [...root.querySelectorAll('input[type="password"]')].filter(isVisible).length === 2;
    if (createsAccount(text) || (config.mode === "signin" && JOIN_HEADING_RE.test(headingOf(root)))) return false;
    return !english || SIGNIN_TASK_RE.test(text) || saysSignIn(root, null) || SIGNIN_WORDS_RE.test(pathWords());
  }

  // The button that submits this step: a Sign in button for a sign-in, a Create
  // account button for a sign-up (never the other one), else one whose text
  // says Continue, Next and the like (or, for a lone email box, asks for a code
  // or link), or, in a <form>, its submit button if that fits the step (see
  // onlySubmit) or, next to an email field, has no text at all (an arrow icon).
  // Null while the button is switched off: then no other one stands in for it.
  function submitButton(root, step, fields) {
    const ready = (b) => (b && !isOff(b) ? b : null);
    let off = false;
    const own = (b) => {
      if (b && isOff(b) && (step === "code" || !verifyButton(b))) off = true;
      return ready(b);
    };
    const find = (re, not) => own(findSubmit(root, re, not));
    let named;
    if (step === "signin") named = find(SIGNIN_BUTTON_RE) || find(SUBMIT_TEXT_RE, CREATE_BUTTON_RE);
    else if (step === "signup") named = find(CREATE_BUTTON_RE) || find(SUBMIT_TEXT_RE, SIGNIN_BUTTON_RE);
    else if (step === "email") named = own(emailButton(root));
    else named = find(SUBMIT_TEXT_RE) || (step === "code" && find(CODE_STEP_TEXT_RE));
    if (named || off) return named;
    const arrow = ["signin", "signup", "email"].includes(step) && fields.some((f) => f.kind === "email");
    return ready(onlySubmit(root, step) || (arrow && unlabeledSubmit(root)));
  }

  // A step that is part of signing up, which "Only sign in" never submits.
  function signUpStep(form) {
    const { root, step, fields } = form;
    if (step === "signup") return true;
    if (step === "email") {
      const button = emailStepButton(root);
      const text = button ? buttonText(button) : "";
      if (SIGNIN_BUTTON_RE.test(text) || (SIGNIN_ABROAD_RE.test(text) && !EITHER_RE.test(text))) return false;
      return startsSignUp(root, button);
    }
    if (step !== "site") return false;
    const has = (kind) => fields.some((f) => f.kind === kind);
    return !!findSubmit(root, CREATE_BUTTON_RE) || SIGNUP_KINDS.some(has) || fields.filter((f) => f.kind === "password").length === 2 || saysCreate(root) || signsUpAbroad(root);
  }

  // Keyed by the step and its fields, not the URL: a rejected sign-in often
  // comes back at a slightly different address, and it must not be retried there.
  // A code box that is a step of its own counts too: it's part of the form again
  // once its Verify goes off. A Verify that Register waits for has a key of its
  // own, as Register is still to come.
  function stepKey(form, button) {
    const { root, step, fields } = form;
    const help = helps(root, step, button);
    const codes = help ? [] : codesApart(form).map((el) => ({ el, kind: "code" }));
    const all = codes.length ? [...fields, ...codes].sort((a, b) => (precedes(a.el, b.el) ? -1 : 1)) : fields;
    return `step:${step}:${all.map((f) => f.kind).join(",")}${help ? ":verify" : ""}`;
  }

  // The code boxes in this form that are a step of their own, for their Verify.
  function codesApart({ root, step, fields }) {
    if (step === "code" || root === document.body) return [];
    const verifies = buttonsOf(root).filter((b) => !isOff(b) && verifyButton(b));
    const controls = verifies.length ? visibleControls() : [];
    const codes = new Set(verifies.map((b) => verifiedCode(b, controls)));
    return [...codes].filter((el) => el && inside(root, el) && !fields.some((f) => f.el === el));
  }

  // "step:signup:email,code,password" -> "step:signup:email,password"
  const withoutCode = (key) => key.replace(/^(\w+:\w+:)([\w,]*)/, (all, step, kinds) => step + kinds.split(",").filter((kind) => kind !== "code").join(","));

  // Was this sent before, or the same with a code box that is gone since?
  const sentBefore = (key, notes) => notes.some((note) => note === key || (note !== withoutCode(note) && withoutCode(note) === key));

  // Is this the Verify of one box, in a form with a main button (which is off)?
  function helps(root, step, button) {
    return step !== "code" && verifyButton(button) && buttonsOf(root).some((b) => !verifyButton(b) && SUBMIT_TEXT_RE.test(buttonText(b)));
  }

  // Fill one form; return it as a candidate to submit, or null.
  function handleForm(form) {
    const { root, fields, step } = form;
    let filledNew = false;
    for (const { el, kind } of fields) {
      if (!FILL_KINDS[step].includes(kind)) continue;
      if (kind === "code" && !codes.has(el)) requestCode(el);
      const value = valueFor(el, kind);
      if (!value || el.readOnly || isOff(el)) continue;
      // First time, always write our value: autofill from Chrome or other
      // extensions often doesn't reach the page's framework state. After that,
      // refill email/password if something (e.g. a resume import) cleared them.
      const times = filled.get(el) || 0;
      if (times && (el.value || !REFILL_KINDS.has(kind) || times >= MAX_FILLS)) continue;
      filled.set(el, times + 1);
      filledNew = true;
      fill(el, value);
    }

    if (!config.autoSubmit) return null;
    if (fields.some((f) => !f.kind || f.kind === "bareCode" || !f.el.value)) return null; // unknown or empty field: leave it to the user
    if (hasOtherControls(root)) return null; // radios/text areas: an application form, not a login
    if (site?.readyToSubmit && !site.readyToSubmit()) return null; // e.g. a notice still to accept
    const button = submitButton(root, step, fields);
    if (!button || !maySend(form, button)) return null;
    return { ...form, key: stepKey(form, button), filledNew };
  }

  // Each step goes out once, and not before the code boxes in it are filled. A
  // code box's own Verify is pressed in the code's own step.
  function maySend(form, button) {
    const { root, step, fields } = form;
    const apart = codesApart(form);
    if (apart.includes(verifiedCode(button))) return false;
    if (sentBefore(stepKey(form, button), [...submittedSteps, ...recentNotes().map((note) => note.key)])) return false;
    if (helps(root, step, button)) return !pressed.has(button);
    if (apart.some((el) => !el.value)) return false;
    // The same fields, grouped another way since: a button came on in between.
    return !fields.every((f) => submittedFields.get(f.el)?.has(step));
  }

  // The form the mode prefers (sign-up in "Always create an account first",
  // otherwise sign-in) goes first. The other kind is submitted only when the
  // page has none of the preferred kind, or once our first try was rejected.
  // "Only sign in" never submits a sign-up step.
  function maySubmit(form, forms) {
    if (config.mode === "signin" && signUpStep(form)) return false;
    if (form.step !== "signin" && form.step !== "signup") return true;
    const preferred = config.mode === "create" ? "signup" : "signin";
    if (form.step === preferred) return true;
    return !forms.some((f) => f.step === preferred) || (triedLoginRecently() && loginFailed() === true);
  }

  function rank(form) {
    if (config.mode === "create" && form.step === "signup") return 1.5; // before a sign-in form
    // Of two sign-in forms, the one that says so ("Déjà inscrit ?" beside "Nouveau candidat").
    const heading = form.step === "signin" ? headingOf(form.root) : "";
    const other = heading && !SIGNIN_WORDS_RE.test(heading) && !HAS_ACCOUNT_RE.test(heading) && aboutAbroad(form.root, heading) !== "in";
    return STEP_ORDER.indexOf(form.step) + (other ? 0.2 : 0);
  }

  // Many login pages re-render right after a form appears, which swallows an
  // early click, so wait until nothing new was filled for SUBMIT_DELAY_MS. Only
  // one form is submitted at a time.
  function schedule(form) {
    if (pending && pending.root === form.root && pending.key === form.key && !form.filledNew) return;
    clearTimeout(pending?.timer);
    pending = { root: form.root, key: form.key, timer: setTimeout(() => submitNow(form), SUBMIT_DELAY_MS) };
  }

  function submitNow(form) {
    const { root, step, fields } = form;
    pending = null;
    // Submitting, the extension or this site may have been switched off meanwhile.
    if (!config.autoSubmit || !stillOn() || !root.isConnected) return;
    if (config.mode === "signin" && signUpStep(form)) return;
    const controls = visibleControls();
    const groupOf = grouping(controls);
    const still = controls.filter((el) => groupOf(el) === root);
    if (!still.length || still.some((el) => !el.value)) return; // re-rendered and wiped
    // Grouped another way since, as the Verify beside the code box came on or
    // went off (unless the page drew the fields anew).
    const there = fields.map((f) => f.el).filter((el) => controls.includes(el));
    if (there.some((el) => !still.includes(el)) || (there.length === fields.length && still.length > there.length)) return tick(site);
    if (site?.readyToSubmit && !site.readyToSubmit()) return;
    // Filling can switch buttons on ("Create account"), which can show that the
    // form is for something else: then the next tick takes it from there.
    if (stepOf(root, fields) !== step) return;
    const button = submitButton(root, step, fields);
    if (!button || !maySend(form, button)) return;
    const key = stepKey(form, button);
    submittedSteps.add(key);
    pressed.add(button);
    if (!helps(root, step, button)) for (const el of [...fields.map((f) => f.el), ...codesApart(form)]) submittedFields.set(el, new Set([...(submittedFields.get(el) || []), step]));
    rememberSubmit(key);
    if (fields.some((f) => f.kind === "password")) rememberPageText();
    button.click();
  }

  // Answers from the worker can arrive after the user switched the extension
  // off or excluded this site, and they re-run tick() directly.
  function stillOn() {
    return config.enabled && siteEnabled(location.hostname, config);
  }

  // Of two email-first steps, the one in the main content; then one that says
  // sign in (or, in "Always create an account first", create an account); then
  // one with a Continue or Sign in button rather than one that emails a code or
  // link; then one whose button can be pressed now, or that has our email.
  function emailStepScore({ root, fields }) {
    const button = emailStepButton(root);
    const text = buttonText(button);
    const named = EMAIL_STEP_TEXT_RE.test(text);
    const wanted = config.mode === "create" ? CREATE_ACCOUNT_WORDS_RE.test(headingOf(root)) : saysSignInItself(root, named ? button : null);
    return (
      (root.closest(LANDMARKS) ? 0 : 8) +
      (wanted ? 4 : 0) +
      (named || NEXT_ABROAD_RE.test(text) || SIGNIN_ABROAD_RE.test(text) ? 2 : 0) +
      (!isOff(button) || filled.has(fields[0].el) ? 1 : 0)
    );
  }

  function findForms() {
    const controls = visibleControls();
    const groupOf = grouping(controls);
    const byRoot = new Map();
    for (const el of controls) {
      const root = groupOf(el);
      if (!byRoot.has(root)) byRoot.set(root, []);
      byRoot.get(root).push({ el, kind: classify(el) });
    }
    let forms = [];
    for (const [root, fields] of byRoot) firstField.set(root, fields[0].el);
    for (const [root, fields] of byRoot) {
      const step = stepOf(root, fields);
      if (!step) continue;
      // A bare "code" box counts as the verification code only in a code step.
      for (const f of fields) if (f.kind === "bareCode" && step === "code") f.kind = "code";
      forms.push({ root, fields, step });
    }
    // "Employers" beside "Job seekers": only the latter.
    const seekers = forms.filter((f) => !EMPLOYER_RE.test(headingOf(f.root)));
    if (seekers.length) forms = seekers;
    // The code page after our own step: an email box beside the code (to change
    // the address, or have another code sent) isn't a step.
    if (forms.some((f) => f.step === "code") && justSubmitted()) forms = forms.filter((f) => f.step !== "email");
    // One email-first step per page: the likeliest, or the first of those.
    const emailSteps = forms.filter((f) => f.step === "email");
    if (emailSteps.length > 1) {
      const scores = emailSteps.map(emailStepScore);
      const keep = emailSteps[scores.indexOf(Math.max(...scores))];
      forms = forms.filter((f) => f.step !== "email" || f === keep);
    }
    return forms;
  }

  function tick(siteHints) {
    if (!stillOn()) return;
    site = siteHints;
    known = new Map();
    let forms;
    try {
      forms = findForms();
    } finally {
      known = null; // filling can change the page
    }
    // With automatic submitting off, the user presses every button: the site's
    // own buttons, consents and privacy notices, and the Create account link.
    if (config.autoSubmit) {
      clickSiteButtons();
      tickSiteCheckboxes();
      chooseSiteSelects();
      site?.extra?.();
      if (fallBackToCreateAccount(forms)) return;
    }
    const candidates = forms.map(handleForm).filter(Boolean);
    const next = candidates.filter((c) => maySubmit(c, forms)).sort((a, b) => rank(a) - rank(b))[0];
    if (next) schedule(next);
  }

  return { tick };
})();
