import { useEffect, useState } from 'react'
import './App.css'

type HealthResponse = {
  status: 'ok' | 'error'
  service?: string
  database?: { configured: boolean; available: boolean }
  image_roots?: { configured: number; available: number; unavailable: number }
  message?: string
}

function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [loading, setLoading] = useState(true)

  const checkHealth = async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/picshelf/health')
      const data = (await response.json()) as HealthResponse
      setHealth(response.ok ? data : { ...data, status: 'error' })
    } catch {
      setHealth({
        status: 'error',
        message: 'PersonalHub APIに接続できません。',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void checkHealth()
  }, [])

  return (
    <main className="app-shell">
      <header className="app-header">
        <a className="brand" href="/react/PicShelf/">PicShelf</a>
        <span className="brand-caption">Image Library</span>
      </header>

      <section className="welcome">
        <p className="eyebrow">PERSONAL IMAGE LIBRARY</p>
        <h1>画像を、ひとつの場所で。</h1>
        <p className="description">
          PCやスマートフォンから画像を整理・検索できるライブラリを準備しています。
        </p>
      </section>

      <section className="status-panel" aria-live="polite">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">SYSTEM STATUS</p>
            <h2>PersonalHubとの接続</h2>
          </div>
          <span className={loading ? 'status-badge pending' : health?.status === 'ok' ? 'status-badge online' : 'status-badge offline'}>
            {loading ? '確認中' : health?.status === 'ok' ? '接続済み' : '未接続'}
          </span>
        </div>

        {loading ? (
          <p className="status-message">APIの状態を確認しています…</p>
        ) : health?.status === 'ok' ? (
          <div className="status-grid">
            <div className="status-item">
              <span>サービス</span>
              <strong>{health.service ?? 'PicShelf'}</strong>
            </div>
            <div className="status-item">
              <span>専用データベース</span>
              <strong>{health.database?.available ? '利用可能' : '未初期化'}</strong>
            </div>
            <div className="status-item">
              <span>画像フォルダ</span>
              <strong>{health.image_roots?.available ?? 0} / {health.image_roots?.configured ?? 0}</strong>
            </div>
          </div>
        ) : (
          <p className="status-message error">
            {health?.message ?? 'PersonalHub APIに接続できません。'}
          </p>
        )}

        <button className="refresh-button" type="button" onClick={() => void checkHealth()} disabled={loading}>
          状態を再確認
        </button>
      </section>

      <footer className="app-footer">PicShelf · Powered by PersonalHub</footer>
    </main>
  )
}

export default App
