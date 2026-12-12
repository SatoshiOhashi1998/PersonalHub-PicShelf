import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'

type HealthResponse = {
  status: 'ok' | 'error'
  service?: string
  database?: { configured: boolean; available: boolean }
  image_roots?: { configured: number; available: number; unavailable: number }
  message?: string
}
type ImageRoot = {
  id: number
  name: string
  enabled: boolean
  available: boolean
  image_count: number
  existing_count: number
  missing_count: number
}
type ScanJob = {
  root_id: number
  root_name: string
  status: string
  files_found: number
  added_count: number
  updated_count: number
  missing_count: number
  error_count: number
  started_at: string
  finished_at: string | null
  message: string
}
type ImageItem = {
  id: number
  root_name: string
  relative_path: string
  filename: string
  title: string | null
  file_exists: boolean
  is_favorite: boolean
  mime_type: string | null
  file_size: number | null
  file_url: string | null
  thumbnail_url: string | null
}
type ImageResponse = {
  items: ImageItem[]
  pagination: { page: number; per_page: number; total: number; total_pages: number }
}

const isRunning = (status: string) => status === 'queued' || status === 'running'

function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [roots, setRoots] = useState<ImageRoot[]>([])
  const [jobs, setJobs] = useState<ScanJob[]>([])
  const [images, setImages] = useState<ImageResponse | null>(null)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [selectedImage, setSelectedImage] = useState<ImageItem | null>(null)
  const [favoriteOnly, setFavoriteOnly] = useState(false)

  const loadHealth = useCallback(async () => {
    const response = await fetch('/api/picshelf/health')
    const data = (await response.json()) as HealthResponse
    setHealth(response.ok ? data : { ...data, status: 'error' })
  }, [])

  const loadRoots = useCallback(async () => {
    const response = await fetch('/api/picshelf/roots')
    if (!response.ok) throw new Error('画像フォルダの情報を取得できませんでした。')
    const data = (await response.json()) as { items: ImageRoot[] }
    setRoots(data.items)
  }, [])

  const loadImages = useCallback(async (search = '', onlyFavorites = favoriteOnly) => {
    const params = new URLSearchParams({ page: '1', per_page: '30' })
    if (search.trim()) params.set('q', search.trim())
    if (onlyFavorites) params.set('favorite', 'true')
    const response = await fetch(`/api/picshelf/images?${params.toString()}`)
    if (!response.ok) throw new Error('画像一覧を取得できませんでした。')
    setImages((await response.json()) as ImageResponse)
  }, [favoriteOnly])

  const loadJobs = useCallback(async () => {
    const response = await fetch('/api/picshelf/scan/status')
    if (!response.ok) throw new Error('スキャン状態を取得できませんでした。')
    const data = (await response.json()) as { items: ScanJob[] }
    setJobs(data.items)
  }, [])

  const refreshAll = useCallback(async () => {
    setError('')
    try {
      await Promise.all([loadHealth(), loadRoots(), loadImages(), loadJobs()])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'データの取得に失敗しました。')
    } finally {
      setLoading(false)
    }
  }, [loadHealth, loadRoots, loadImages, loadJobs])

  useEffect(() => {
    void refreshAll()
  }, [refreshAll])

  useEffect(() => {
    if (!jobs.some((job) => isRunning(job.status))) return
    const timer = window.setInterval(() => {
      void Promise.all([loadJobs(), loadRoots(), loadImages()])
    }, 2000)
    return () => window.clearInterval(timer)
  }, [jobs, loadJobs, loadRoots, loadImages])

  const startScan = async (rootId?: number) => {
    setScanning(true)
    setError('')
    try {
      const response = await fetch('/api/picshelf/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rootId ? { root_id: rootId } : {}),
      })
      const data = (await response.json()) as {
        started_root_ids?: number[]
        already_running_root_ids?: number[]
        message?: string
      }
      if (!response.ok) throw new Error(data.message ?? 'スキャンを開始できませんでした。')
      await Promise.all([loadJobs(), loadRoots(), loadImages()])
      if (!data.started_root_ids?.length && data.already_running_root_ids?.length) {
        setError('対象の画像フォルダはすでにスキャン中です。')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'スキャンを開始できませんでした。')
    } finally {
      setScanning(false)
    }
  }

  const searchImages = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    try {
      await loadImages(query)
    } catch (err) {
      setError(err instanceof Error ? err.message : '検索に失敗しました。')
    }
  }

  const toggleFavorite = async (item: ImageItem) => {
    const nextValue = !item.is_favorite
    try {
      const response = await fetch(`/api/picshelf/images/${item.id}/favorite`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_favorite: nextValue }),
      })
      const data = (await response.json()) as { message?: string }
      if (!response.ok) throw new Error(data.message ?? 'お気に入りを更新できませんでした。')
      setImages((current) => current ? {
        ...current,
        items: favoriteOnly && !nextValue
          ? current.items.filter((image) => image.id !== item.id)
          : current.items.map((image) => image.id === item.id ? { ...image, is_favorite: nextValue } : image),
        pagination: favoriteOnly && !nextValue
          ? { ...current.pagination, total: Math.max(0, current.pagination.total - 1) }
          : current.pagination,
      } : current)
      setSelectedImage((current) => current?.id === item.id ? { ...current, is_favorite: nextValue } : current)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'お気に入りを更新できませんでした。')
    }
  }

  const activeJobs = jobs.filter((job) => isRunning(job.status))
  const totalImages = roots.reduce((sum, root) => sum + root.existing_count, 0)

  return (
    <main className="app-shell">
      <header className="app-header">
        <a className="brand" href="/react/PicShelf/">PicShelf</a>
        <span className="brand-caption">Image Library</span>
        <span className="header-spacer" />
        <button className="subtle-button" type="button" onClick={() => void refreshAll()} disabled={loading}>
          再読み込み
        </button>
      </header>

      <section className="welcome">
        <p className="eyebrow">PERSONAL IMAGE LIBRARY</p>
        <h1>画像を、ひとつの場所で。</h1>
        <p className="description">
          PCやスマートフォンから、複数の画像フォルダをまとめて検索・整理できます。
        </p>
      </section>

      <section className="overview-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">LIBRARY OVERVIEW</p>
            <h2>ライブラリ</h2>
          </div>
          <span className={health?.status === 'ok' ? 'status-badge online' : 'status-badge offline'}>
            {loading ? '確認中' : health?.status === 'ok' ? 'PersonalHub 接続済み' : '未接続'}
          </span>
        </div>
        <div className="overview-grid">
          <div className="overview-item">
            <span>登録画像</span>
            <strong>{totalImages.toLocaleString('ja-JP')}</strong>
          </div>
          <div className="overview-item">
            <span>画像フォルダ</span>
            <strong>{roots.length}</strong>
          </div>
          <div className="overview-item">
            <span>スキャン中</span>
            <strong>{activeJobs.length}</strong>
          </div>
        </div>
        <div className="toolbar">
          <div>
            <strong>画像フォルダをスキャン</strong>
            <p>登録されたフォルダを確認し、新しい画像や変更をライブラリに反映します。</p>
          </div>
          <button className="primary-button" type="button" onClick={() => void startScan()} disabled={scanning || activeJobs.length > 0 || roots.length === 0}>
            {scanning ? '開始中…' : activeJobs.length > 0 ? 'スキャン中…' : 'すべてスキャン'}
          </button>
        </div>
        {roots.length > 0 && (
          <div className="root-list">
            {roots.map((root) => {
              const job = jobs.find((item) => item.root_id === root.id)
              return (
                <div className="root-row" key={root.id}>
                  <div className="root-info">
                    <span className="root-name">{root.name}</span>
                    <span className="root-meta">
                      {root.available ? `${root.existing_count.toLocaleString('ja-JP')} 枚` : 'フォルダにアクセスできません'}
                      {job && isRunning(job.status) ? ` · ${job.files_found.toLocaleString('ja-JP')} 件確認済み` : ''}
                    </span>
                    {job && <span className="scan-message">{job.message}</span>}
                  </div>
                  <button className="small-button" type="button" onClick={() => void startScan(root.id)} disabled={!root.available || scanning || Boolean(job && isRunning(job.status))}>
                    個別スキャン
                  </button>
                </div>
              )
            })}
          </div>
        )}
        {activeJobs.map((job) => (
          <div className="progress-row" key={job.root_id}>
            <div className="progress-label">
              <span>{job.root_name} をスキャン中</span>
              <span>{job.files_found.toLocaleString('ja-JP')} 件検出</span>
            </div>
            <div className="progress-track"><span /></div>
          </div>
        ))}
        {error && <p className="error-message" role="alert">{error}</p>}
      </section>

      <section className="library-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">YOUR IMAGES</p>
            <h2>画像一覧</h2>
          </div>
          <span className="result-count">{images?.pagination.total.toLocaleString('ja-JP') ?? '—'} 件</span>
        </div>
        <div className="library-controls">
          <form className="search-form" onSubmit={searchImages}>
          <input
            aria-label="画像を検索"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ファイル名・タイトルで検索"
          />
          <button className="primary-button" type="submit">検索</button>
          </form>
          <button
            className={favoriteOnly ? 'filter-button active' : 'filter-button'}
            type="button"
            onClick={() => {
              const next = !favoriteOnly
              setFavoriteOnly(next)
              void loadImages(query, next)
            }}
          >
            {favoriteOnly ? '★ お気に入り表示中' : '☆ お気に入り'}
          </button>
        </div>
        {loading ? (
          <p className="empty-state">ライブラリを読み込んでいます…</p>
        ) : images?.items.length ? (
          <div className="image-grid">
            {images.items.map((item) => (
              <article className="image-card" key={item.id}>
                <button className="image-preview-button" type="button" onClick={() => setSelectedImage(item)} aria-label={`${item.filename} の詳細を表示`}>
                  {item.thumbnail_url ? (
                    <img src={item.thumbnail_url} alt={item.title || item.filename} loading="lazy" />
                  ) : (
                    <div className="image-placeholder">画像を表示できません</div>
                  )}
                </button>
                <div className="image-card-caption">
                  <strong title={item.title || item.filename}>{item.title || item.filename}</strong>
                  <span>{item.root_name} · {item.relative_path}</span>
                  <button
                    className={item.is_favorite ? 'favorite-button active' : 'favorite-button'}
                    type="button"
                    onClick={() => void toggleFavorite(item)}
                    aria-label={item.is_favorite ? 'お気に入りを解除' : 'お気に入りに追加'}
                    aria-pressed={item.is_favorite}
                  >
                    {item.is_favorite ? '★ お気に入り' : '☆ お気に入りに追加'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <strong>画像はまだ登録されていません</strong>
            <p>「すべてスキャン」を実行すると、対応する画像ファイルがここに表示されます。</p>
          </div>
        )}
      </section>

      {selectedImage && (
        <div className="detail-backdrop" role="presentation" onClick={() => setSelectedImage(null)}>
          <section className="detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detail-title" onClick={(event) => event.stopPropagation()}>
            <div className="detail-header">
              <h2 id="detail-title">画像の詳細</h2>
              <button className="subtle-button" type="button" onClick={() => setSelectedImage(null)}>閉じる</button>
            </div>
            {selectedImage.file_url && <img className="detail-image" src={selectedImage.file_url} alt={selectedImage.title || selectedImage.filename} />}
            <h3>{selectedImage.title || selectedImage.filename}</h3>
            <dl className="detail-list">
              <dt>ファイル名</dt><dd>{selectedImage.filename}</dd>
              <dt>保存フォルダ</dt><dd>{selectedImage.root_name}</dd>
              <dt>相対パス</dt><dd>{selectedImage.relative_path}</dd>
              <dt>ファイルサイズ</dt><dd>{selectedImage.file_size == null ? '—' : `${(selectedImage.file_size / 1024 / 1024).toFixed(2)} MB`}</dd>
            </dl>
            <button className={selectedImage.is_favorite ? 'primary-button' : 'small-button'} type="button" onClick={() => void toggleFavorite(selectedImage)}>
              {selectedImage.is_favorite ? '★ お気に入りを解除' : '☆ お気に入りに追加'}
            </button>
          </section>
        </div>
      )}
      <footer className="app-footer">PicShelf · Powered by PersonalHub</footer>
    </main>
  )
}

export default App
