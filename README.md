# app-feedback

Chrome MV3 拡張機能と Cloudflare Workers / D1 による、ページ要素に紐付けたフィードバック共有ツールです。Google ログイン後、任意の HTTP(S) サイトで要素を選択し、コメントと番号付きピンを共有できます。管理画面、AI、スクリーンショット、R2、拡張機能の一般公開は対象外です。

## 共有範囲と保存データ

**同じ API にログインした全ユーザーが同じサイト・ページのコメントを共有します。** サイトの所有権や、そのサイトへのアクセス権は検証しません。ログインが必要なページでも共有範囲は変わりません。コメント、表示テキスト、パスには共有してよい内容だけを含めてください。

サイトはスキーム・ホスト名・ポートの完全一致で区別し、最初の投稿時に作成します。空の一覧を読むだけでは作成しません。ページは正規化パスで区別し、クエリとフラグメントは送信・保存しません。`/app/` と `/app` は同じページです。ハッシュやクエリで画面を切り替えるアプリには対応しません。

保存する対象情報は位置ベースのセレクター、タグ、直接のテキスト最大120文字、ビューポートに対する相対矩形です。DOM 全体、HTML、属性値、フォーム値、Cookie、ページの認証ヘッダーは取得・保存しません。フォーム、編集可能な領域・非公開領域・非表示領域とその子孫は選択対象外です。機密領域には `data-private` を指定してください。ただし、通常の表示テキストやユーザーが書くコメントに個人情報が含まれる可能性はあります。

Google 認証では `openid profile` を要求します。D1 に Google subject のハッシュと表示名を保存し、表示名はほかのログイン済みユーザーの一覧・ピン詳細に表示します。メール、写真、Google トークンは保存しません。アプリトークンの有効期間は24時間で、ハッシュ化して保存します。ログアウトはコメントを保持してトークンを失効させます。オフライン時はローカル認証情報だけを消去し、サーバーでは通常の期限が適用されます。Chrome 自体の Google ログイン状態は変えません。

## ローカルセットアップ

Node.js 22 LTS、pnpm 10.9.0 を使用し、リポジトリのルートで実行します。Wrangler と Workers 用の Vitest プラグインは互換性のため固定しているので、ロックファイルを使用してください。ローカル実行に Cloudflare アカウントは不要ですが、Google OAuth の設定は必須です。

```sh
pnpm install --frozen-lockfile
pnpm --filter @app-feedback/api migrate
pnpm --filter @app-feedback/extension build
```

`apps/extension/dist` を Chrome の `chrome://extensions` から開発者モードで読み込みます。[Google ログイン設定](docs/google-login.md)に従い、`apps/api/.dev.vars` を用意してください。

```dotenv
EXTENSION_ORIGINS="chrome-extension://<extension-id>"
GOOGLE_CLIENT_ID="<web-application-client-id>.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="<server-only-client-secret>"
```

許可リストは完全一致・カンマ区切りで、ワイルドカードは使えません。シークレットを拡張機能やリポジトリに含めないでください。`.dev.vars` の変更後は API を再起動します。

```sh
pnpm --filter @app-feedback/api dev --ip 127.0.0.1 --port 8787
# テスト用ページが必要な場合だけ起動: http://localhost:4173/app
pnpm demo
```

レビュー対象アプリは別途起動する必要があります。アプリ URL の登録や初期データ生成は不要です。`0004_site_sharing.sql` を含む全マイグレーションを適用してください。旧セッショントークンは使えず、Google での再ログインが必要です。旧プライベートコメントは別テーブルに残り、自動公開されません。`DEFAULT_SESSION_ID` と `DEFAULT_APP_ID` は使用しません。

本番 API の接続先は Git 管理外の環境設定で管理します。本番接続用ビルドと運用手順は[サーバー設定](docs/server-setup.md)を参照してください。リソース作成・デプロイには承認が必要です。

## 拡張機能固有の挙動

- **コメントを開く** は閲覧モードです。**＋ コメントを書く** を押したときだけ要素選択を開始し、選択対象のクリックによる遷移・送信を抑止します。種類は 不具合 / 提案 / よかった点（赤 / 紫 / 緑）で、初期選択は 提案 です。Escape・キャンセルで選択を終了し、コメント表示を残します。
- 明示的に有効にしたタブだけ、同一オリジンの再読み込み・遷移・戻るで閲覧を復元します。パネルの × または **このタブの表示をやめる** で復元を無効にします。新規タブは自動で有効にしません。ブラウザー・拡張機能の再起動後は再ログインが必要です。
- API のホスト権限と `activeTab`、`scripting`、`storage`、ログイン用 `identity` を使用します。レビュー対象の全サイトへの権限や自動コンテンツスクリプトはありません。非ループバックサイトはそのページでのツールバー操作により `activeTab` を許可します。別オリジンへの遷移で許可が失効し、戻っても再操作が必要な場合があります。
- API はビルド時に固定し、レビュー対象ページやメッセージから決めません。既定は `http://localhost:8787`、開発用ホスト権限は `localhost` / `127.0.0.1` だけです。トークンは信頼済み拡張コンテキスト限定のセッションストレージに置き、コンテンツスクリプトには渡しません。タブの復元設定にはオリジン、API、ログインを識別するハッシュだけを保存します。挿入前には認証状態と現在のタブ URL を確認します。
- 一覧のコメントは対象へスクロール・強調表示し、ピンは詳細を開きます。対象のリンク・ボタンは作動させません。対象が不明なら一覧に残し、位置を推測しません。下書き中はコメント閲覧操作を無効にして下書きを保持します。コメントは15秒ごとに更新します。
- **一覧をコピー** は現在の正規化ページと読み込み済み最大500件を JSON にします。番号、種類、本文、時刻、保存済みセレクター・タグ・抜粋を含み、投稿者名、Google アカウント情報、認証情報、追加の DOM は含めません。HTTPS または localhost とブラウザーの許可・フォーカスが必要で、失敗時はパネルに表示します。クリップボード読み取りや追加権限は要求しません。[Clipboard API の要件](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText)も参照してください。
- ログイン後の **この拡張機能にフィードバック** は入力文（最大500文字）と拡張機能バージョンだけを付けて、このリポジトリの GitHub Issue 編集画面を開きます。GitHub アカウントとユーザーによる最終送信が必要で、Issue は公開されます。ページ URL、レビュー、Google 名、認証情報、画像、ログは添付しません。下書きはポップアップを閉じると失われ、D1・拡張ストレージに保存しません。GitHub トークンや自動 Issue 作成は使用しません。

## 検証

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
# 任意: ローカル Chrome の CDP Extensions.loadUnpacked が必要
# CHROME_PATH で /usr/bin/google-chrome を変更可能
pnpm test:browser
# 任意: Linux / Xvfb でネイティブアクションの権限を検証
pnpm test:permissions
```

`pnpm test` は単体・DOM・初期データ生成の認証情報ファイルテストに加え、Workers ランタイム内の実 SQLite / D1 でマイグレーションと API を検証します。D1 ストレージはテストファイル単位で分離し、API 統合テストは各ケースの前にテーブルの内容を初期化します。`pnpm build` は拡張機能のビルドと Worker のドライランのみで、CI も認証情報やデプロイを必要としません。一部のサンドボックスでは workerd / Chrome の起動とループバックのポート使用に許可が必要です。

拡張機能のリリース候補は [Extension release candidate](.github/workflows/extension-release.yml) が `main` への `apps/extension/manifest.json` の変更で自動生成します。バージョンを更新してマージすると、lint・型チェック・D1 統合テストを含むテスト・ビルド・パッケージ化の成功後に `extension-v<バージョン>` タグを作成します。既存タグは移動せず、別コミットで同じバージョンを再使用すると失敗します。manifest のバージョンを使った ZIP と SHA-256 を、タグ・コミット SHA 付きの Actions artifact に7日間保持します。タグ作成には `contents: write` を使用します。リポジトリのタグ保護規則がある場合は GitHub Actions にタグ作成を許可する必要があります。

既存タグの再ビルドは `main` から手動実行し、`extension-v0.1.5` のようなタグを指定します。タグのコミットが実行対象の `main` に含まれることと manifest のバージョンの一致を確認して、そのコミットをビルドします。ZIP のルートに manifest があり、展開したディレクトリを Chrome に読み込めます。タグ作成後に artifact の保存が失敗した場合も、手動実行で再生成できます。

このパイプラインは localhost 接続用です。本番接続先を含む生成物を公開しないため、接続先の入力や本番設定の読み込みは行いません。既存の manifest key を維持します。GitHub Release 作成、Chrome Web Store 公開、サーバーのデプロイは行いません。本番向け配布は接続先の開示範囲と配布方法の承認が必要です。ローカルでのパッケージ検証は `pnpm build` 後に `node scripts/package-extension.mjs` を実行します（`zip` が必要）。Actions 上の検証後も、実 Google ログインと2プロファイルでの手動受入は残ります。

Dependabot が作成した同一リポジトリ内の `main` 向け PR は、更新種別を問わず CI の `checks` 成功後に squash 自動マージを有効にします。検証したコミットと PR の最新コミットが一致することを確認します。GitHub 側で Allow auto-merge と squash マージを有効にし、`main` の必須ステータスチェックに `checks` を指定する必要があります。追加の必須レビューなどがあれば、その条件も満たすまで待機します。

ブラウザーテストは一時 D1・2つの一時 Chrome プロファイルに Google 認証済み参加者を投入し、投稿・ピン共有・ルート分離・復元・明示的な非表示・セレクター劣化・二重挿入・ホスト削除・CSS 分離・Escape・機密データ非保存を検証します。終了時に一時データを削除し、スクリーンショットや公開は行いません。実際の Google 同意は検証せず、署名・state・PKCE・異常系は生成鍵と Google 応答のモックで検証します。製品に認証回避用エンドポイント・フラグはありません。

通常のブラウザーテストはループバック権限内のため、非ループバックサイトの activeTab を検証しません。権限テストでは一時 Chrome 内だけで `review.test` をローカルに解決し、一時 manifest に権限を増やさず `Ctrl+Shift+Y` アクションを追加します。PID とランダムなページタイトルが一致するウィンドウに XTest で入力し、操作前の挿入拒否、操作による許可、A→D1→B、同一オリジンでの許可維持、別オリジン遷移後の失効を検証します。許可後の挿入は信頼済みポップアップページのメッセージで駆動し、人によるツールバークリックや目視確認は証明しません。

権限テストには Linux、Python 3、Xvfb、`xkbcomp`、`xkeyboard-config`、`libX11.so.6`、`libXtst.so.6` が必要です。独立した Xvfb を起動し、TCP・ファイルシステム X11 リスナーを無効にして Linux の抽象 UNIX ソケットだけを使います。既存デスクトップにはキーを送りません。`XVFB_PATH` で実行ファイルを変更できます。システムパッケージを使えない場合は [conda-forge Xvfb](https://github.com/conda-forge/xorg-xvfb-server-feedstock) も利用できます。

```sh
# micromamba が導入済みの場合。sudo やシェル初期化は不要
micromamba create --prefix "$PWD/.local/browser-tools" --channel conda-forge --override-channels --yes xorg-xvfb-server xkeyboard-config
XVFB_PATH="$PWD/.local/browser-tools/bin/Xvfb" pnpm test:permissions
```

一時ディスプレイ、プロファイル、manifest、D1 は終了時に削除します。このテストはネイティブ依存があるため PR の必須チェックから分離し、`Extension permissions` ワークフローで週次・手動実行します。残る実アカウント・実アプリの確認は[手動受入手順](docs/manual-test.md)を参照してください。

## 制約

- 位置ベースのセレクターは DOM 変更で古くなります。一意性、元のタグ、取得時の安全なテキストを確認し、不一致なら一覧だけに残します。同一位置で同じ要素が入れ替わる場合は誤認の余地があります。iframe、ページ側 Shadow DOM、canvas 内部、別オリジン埋め込みには対応しません。
- DOM・スクロール・サイズ変更は100 ms のデバウンス、受動的な SPA パス検知は250 ms 間隔です。選択・送信・非同期応答時にも現在の URL を確認し、古い応答と旧ルートの下書きを破棄します。注入ホストの削除や文書離脱時にリスナー・タイマーを解除します。Shadow DOM は CSS と通常の DOM アクセスを分離しますが、ページによるホスト削除や先行イベント処理を防げないため、悪意あるページのレビューは避けてください。
- URL のドットセグメントは正規化し、曖昧なエンコード済みスラッシュ・バックスラッシュは拒否します。パス自体に識別情報が含まれる場合があります。サーバーは送信 URL を取得しません。CORS やページ URL は実タブ・サイトへのアクセス権の証明ではありません。
- Google ログイン開始・完了はそれぞれ10回/IP/分、認証済みフィードバックは120回/参加者/分です。固定窓の境界ではバーストでき、同じ NAT の利用者は枠を共有します。D1 の短命なバケット識別子はハッシュ化し、後続リクエストで削除します。CF-Connecting-IP を信頼できるのは Cloudflare 配下だけで、ローカルでは偽装可能です。公開サービス向けの堅牢化や分散負荷試験は未実施です。
- 読み取りはルートごとの最新500件を時系列順で返します。削除・管理・失効 UI、包括的なエクスポート、一般配布、管理されたデプロイは後続課題です。旧招待・セッションのテーブルと API は互換性のためサイト共有から分離して残します。

API の詳細は [API 契約](docs/api-contract.md)、今後の範囲は[実装計画](docs/implementation-plan.md)を参照してください。構成は `packages/shared`（Zod・正規化・型）、`apps/api`（Hono・D1）、`apps/extension`（ポップアップ・分離 UI・通信）、`scripts/browser-smoke.mjs`（ブラウザー検証）です。

PR の CI は通常の検証に加え、Chrome のブラウザーテスト、実ビルドの ZIP 化、生成 manifest の権限許可リスト、追跡ファイルの機密設定・認証情報パターン、Git 履歴の Gitleaks スキャン、actionlint によるワークフローとシェルの検証を実行します。Chrome は Ubuntu runner のインストール済みバイナリを使用します。機密情報スキャンは未知の本番 URL や個人情報を完全には識別できないため、公開前の差分確認も必要です。追加ジョブをマージ条件にする場合は `workflow-validation` と `secret-scan` も必須チェックに指定してください。

Dependabot が PR を作れない npm のアラートには [fallback repair](.github/workflows/dependabot-repair.yml) を使用できます。既定は無効です。承認後、リポジトリ変数 `DEPENDABOT_REPAIR_ENABLED=true` と secret `DEPENDABOT_REPAIR_TOKEN` を設定します。トークンはこのリポジトリ限定の fine-grained PAT とし、Dependabot alerts の read、Contents と Pull requests の read/write を付与します。通常の PR CI を起動するため、PR 作成に `GITHUB_TOKEN` は使いません。検出・依存更新と検証・公開は別の runner に分離し、トークンは検出・公開ステップだけに渡します。検証後は依存ファイルの差分だけを転送します。各 job は `main` を直接 checkout し、検出時のコミットとの一致を検証します。処理中に `main` が進んだ場合は停止するため、再実行が必要です。検証 job で共有の依存キャッシュは復元・保存しません。スクリプト変更、ファイル追加・削除、モード変更を含む差分は公開しません。公開直前にアラートと重複 PR を再確認します。

週次・手動実行で、作成から24時間以上経過した未修正アラートを1件だけ試みます。既存 PR に同じ advisory、アラート URL、修正ブランチがある場合、または Dependabot PR に同じパッケージ名がある場合は除外します。Dependabot の失敗状態を直接検出する仕組みではなく、PR のないアラートへの補完です。直接の親を現行のバージョン範囲内で更新し、対象 advisory が残れば最新バージョンまで更新します。Wrangler または `@cloudflare/vitest-plugin` が更新対象の場合は、ワークスペースの直接依存に含まれる両パッケージをまとめて更新します。override やソースコード修正は行いません。

対象 advisory が `pnpm audit` から消え、lint・型チェック・Workers/D1 を含むテスト・ビルド・CI ポリシー・ZIP 化・ブラウザーテストが成功した場合だけ draft PR を作成します。major 更新を含む場合があり、人によるレビューと通常の PR CI が必要です。既存の Dependabot 自動マージは適用しません。修正版がない場合は対象外とし、更新や検証の失敗は Actions に残します。失敗した古いアラートが後続を待たせる場合は、その原因を解決するか、手動実行の `alert_number` で別のアラートを指定します。指定時も24時間の待機と重複除外は適用します。公開途中の失敗で `security/alert-*` ブランチだけが残った場合は、差分を確認してから手動で復旧してください。既存ブランチの強制更新・削除は行いません。
