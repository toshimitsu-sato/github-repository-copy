# githubのrepository内のissuesやマイルトーン、ラベルをコピー先のリポジトリにコピー

* 実際に利用する前に一度テスト用のリポジトリでの実行を推奨します。
* mac環境での動作は確認していますが、windows環境の場合は一度動作確認をお願いします。

## 前提
* nodeとnpmを端末にインストールする。下記バージョンを推奨
```
node: v24.13.1
npm: 11.8.0
```

## 使い方
1. `npm install`コマンド実行
2. app.js内の`const repoCnf`に移行元と移行先のオーナー名とリポジトリ名を定義
```
const repoCnf = {
    src: { owner: 'owner1', repName: 'transfer-from' },
    dst: { owner: 'owner2', repName: 'transfer-to' }
};

```
3. app.js内の`const users`に移行元と移行先それぞれのオーナー名をkeyにgithubアクセス用のトークンを設定
※アクセストークンの発行は「github api利用のトークン作成手順」を参照。
移行元と移行先それぞれのオーナーが異なる場合は双方で必要です

```
const users = {
    'owner1': 'xxxxx',
    'owner2': 'xxxxxx',
};
```

4. node実行
```
node app.js
```

## 補足
1. github apiは1時間あたりのリクエスト利用数に制限があるため、
コピーするissues量などが多い場合は途中でapiエラーが発生します。(1時間ほど経過すると再度利用可能になります)
本バッチではapiエラー時にポーリングをして利用可能になる時間までwaitする処理も入れているため基本的には完了するまで放置可能ですが、
予期せぬエラーが発生して処理が中断してしまった場合、コマンド実行時に再開するissues番号をパラメータに指定して再度コマンドを実行してください
※再開するissues番号はターミナルのログから判断またはコピー先のgithubの番号などで判断してください

```
node app.js 100
```

#### github api利用のトークン作成手順

1. githubにアクセス(https://github.com/settings/profile)
2. サイドメニューにある「< > Developer settings」を押下
3. 遷移後にサイドメニューにある「Personal access tokens」下の「Tokens(classic)」を選択。
4. 右画面に表示されている「Generate new token」を押下し、「Generate new token(classic)」を選択 
5. 編集画面で「Note」にはtokenの名称を入力(任意の名称で良い)、「Expirration」には有効期限(defaultの30日で良い)。Select scopesは「repo」、「admin:repo_hook」にチェックを入れる 
6. 編集画面下の「Generate token」を押下 
7. 作成後に表示されるtokenをコピー。(この画面でのみ表示されるため必ず保存をしてください。忘れると再作成が必要になります。)
