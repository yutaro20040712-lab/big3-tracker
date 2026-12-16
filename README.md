# BIG3 1RM & IPF GL トラッカー

スクワット・ベンチプレス・デッドリフトのセット記録から **推定1RM** と **IPF GL ポイント（ノーギア / Classic）** を算出し、**実測1RM** とあわせてグラフで確認できる Web アプリです。

## 計算仕様
- **ベンチプレス**: O'Conner式 $w \times (1 + r / 40)$
- **スクワット / デッドリフト**: Epley式 $w \times (1 + r / 30)$
- `1レップ` の場合は係数計算を行わず、挙上重量そのままを 1RM として扱います。
- RPE（任意）を入力した場合は `実質レップ数 = 回数 + (10 - RPE)` として算出します。
- **IPF GL ポイント**: 2020年以降の IPF Classic (ノーギア) 係数を使用（ベンチプレスはベンチ単体係数、スクワット/デッドリフトは3種目係数を単体スコアとして適用）。

## ローカル起動方法
Python がインストールされている環境なら、プロジェクトフォルダで以下を実行してブラウザで開けます：

```powershell
python -m http.server 8080
```

ブラウザで `http://localhost:8080` にアクセスしてください。

## Supabase 連携手順
1. Supabase で新しいプロジェクトを作成します。
2. **SQL Editor** で [`supabase_schema.sql`](supabase_schema.sql) を貼り付けて実行します。
3. 管理者アカウントを作成します：
   - **Authentication → Users** から管理者用のメールアドレス・パスワードでユーザーを作成（またはサインアップ）。
   - 作成されたユーザーの `UID` をコピーし、SQL Editor で以下を実行して管理者として登録します：
     ```sql
     insert into public.admin_users (auth_uid, email)
     values ('<作成したユーザーのUID>', '<管理者メールアドレス>');
     ```
4. アプリの **「設定 / Supabase」** タブを開き、**Project URL** と **anon public key** を入力して保存します。
