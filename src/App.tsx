import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import './App.css'

type Root = { id:number; name:string; path:string; enabled:boolean; available:boolean; image_count:number; existing_count:number; missing_count:number }
type Tag = { id:number; name:string; image_count?:number }
type Directory = {root_id:number;root_name:string;relative_path:string;name:string;depth:number}
type ImageItem = { id:number; root_id:number; root_name:string; relative_path:string; filename:string; title:string|null; description:string|null; file_exists:boolean; is_favorite:boolean; mime_type:string|null; file_size:number|null; width:number|null; height:number|null; file_modified_at:number|null; file_url:string|null; thumbnail_url:string|null; tags:Tag[] }
type PageResult = { items:ImageItem[]; pagination:{page:number;per_page:number;total:number;total_pages:number} }
type Job = {root_id:number;root_name:string;status:string;files_found:number;added_count:number;updated_count:number;missing_count:number;error_count:number;message:string;started_at:string;finished_at:string|null}
type ScanHistory = {id:number;root_id:number;root_name:string;status:string;started_at:string;finished_at:string|null;added_count:number;updated_count:number;missing_count:number;error_count:number}
type ObsidianPost = {id:string;path:string;title:string;source:string;published:string;created:string;description:string;tags:string[];image_count:number;imported_count:number;image_urls:string[]}
type Dashboard = {stats:{total:number;existing:number;missing:number;favorites:number};roots:Array<{id:number;name:string;total:number;existing:number}>;recent:ImageItem[];favorites:ImageItem[]}
type View = 'dashboard'|'images'|'upload'|'obsidian'|'tags'|'missing'|'settings'
const views:Array<{id:View;label:string;icon:string}>=[{id:'dashboard',label:'ダッシュボード',icon:'⌂'},{id:'images',label:'画像一覧',icon:'▦'},{id:'upload',label:'アップロード',icon:'↑'},{id:'obsidian',label:'Obsidian',icon:'⇩'},{id:'tags',label:'タグ管理',icon:'#'},{id:'missing',label:'不足ファイル',icon:'!'},{id:'settings',label:'設定',icon:'⚙'}]
const running=(s:string)=>s==='queued'||s==='running'
const formatSize=(n:number|null)=>n==null?'—':n>=1024*1024? (n/1024/1024).toFixed(2)+' MB':(n/1024).toFixed(1)+' KB'

async function api<T>(url:string, init?:RequestInit):Promise<T>{
  const response=await fetch(url,init)
  const data=await response.json().catch(()=>({message:'サーバーからの応答を読み取れません。'}))
  if(!response.ok)throw new Error((data as {message?:string}).message||'処理に失敗しました。')
  return data as T
}

function App(){
  const [view,setView]=useState<View>('dashboard')
  const [roots,setRoots]=useState<Root[]>([])
  const [jobs,setJobs]=useState<Job[]>([])
  const [history,setHistory]=useState<ScanHistory[]>([])
  const [dashboard,setDashboard]=useState<Dashboard|null>(null)
  const [pageData,setPageData]=useState<PageResult|null>(null)
  const [images,setImages]=useState<ImageItem[]>([])
  const [tags,setTags]=useState<Tag[]>([])
  const [missing,setMissing]=useState<ImageItem[]>([])
  const [selected,setSelected]=useState<ImageItem|null>(null)
  const [query,setQuery]=useState('')
  const queryRef=useRef(query)
  queryRef.current=query
  const [rootFilter,setRootFilter]=useState('')
  const [favoriteFilter,setFavoriteFilter]=useState(false)
  const [selectedTags,setSelectedTags]=useState<number[]>([])
  const [sort,setSort]=useState('date_desc')
  const [page,setPage]=useState(1)
  const [selectedImageIds,setSelectedImageIds]=useState<number[]>([])
  const [bulkFavorite,setBulkFavorite]=useState('')
  const [bulkTagIds,setBulkTagIds]=useState<number[]>([])
  const [bulkTagQuery,setBulkTagQuery]=useState('')
  const [bulkTagMode,setBulkTagMode]=useState<'add'|'remove'|'replace'>('add')
  const [layout,setLayout]=useState<'grid'|'list'>('grid')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [tagName,setTagName]=useState('')
  const [uploadRoot,setUploadRoot]=useState('')
  const [directories,setDirectories]=useState<Directory[]>([])
  const [uploadDirectory,setUploadDirectory]=useState('PicShelf-Uploads')
  const [uploadFiles,setUploadFiles]=useState<File[]>([])
  const [uploading,setUploading]=useState(false)
  const [editTitle,setEditTitle]=useState('')
  const [editDescription,setEditDescription]=useState('')
  const [detailTagIds,setDetailTagIds]=useState<number[]>([])
  const [settings,setSettings]=useState<Record<string,unknown>|null>(null)
  const [authenticated,setAuthenticated]=useState<boolean|null>(null)
  const [authRequired,setAuthRequired]=useState(false)
  const [loginPassword,setLoginPassword]=useState('')
  const [obsidianDirectory,setObsidianDirectory]=useState('')
  const [obsidianPosts,setObsidianPosts]=useState<ObsidianPost[]>([])
  const [selectedObsidian,setSelectedObsidian]=useState<string[]>([])
  const [obsidianRoot,setObsidianRoot]=useState('')
  const [obsidianDestination,setObsidianDestination]=useState('Obsidian-Imports')
  const [obsidianScanning,setObsidianScanning]=useState(false)
  const [obsidianForceReimport,setObsidianForceReimport]=useState(false)

  const loadRoots=useCallback(async()=>{const d=await api<{items:Root[]}>('/api/picshelf/roots');setRoots(d.items)},[])
  const loadDirectories=useCallback(async()=>{const d=await api<{items:Directory[]}>('/api/picshelf/directories');setDirectories(d.items)},[])
  const loadJobs=useCallback(async()=>{const d=await api<{items:Job[]}>('/api/picshelf/scan/status');setJobs(d.items)},[])
  const loadHistory=useCallback(async()=>{const d=await api<{items:ScanHistory[]}>('/api/picshelf/scan/history');setHistory(d.items)},[])
  const loadTags=useCallback(async()=>{const d=await api<{items:Tag[]}>('/api/picshelf/tags');setTags(d.items)},[])
  const loadDashboard=useCallback(async()=>{setDashboard(await api<Dashboard>('/api/picshelf/dashboard'))},[])
  const loadImages=useCallback(async(targetPage=1)=>{
    const p=new URLSearchParams({page:String(targetPage),per_page:'48',sort})
    if(queryRef.current.trim())p.set('q',queryRef.current.trim())
    if(rootFilter)p.set('root_id',rootFilter)
    if(favoriteFilter)p.set('favorite','true')
    selectedTags.forEach(id=>p.append('tag',String(id)))
    const d=await api<PageResult>('/api/picshelf/images?'+p.toString())
    setPageData(d);setImages(d.items);setPage(targetPage)
  },[rootFilter,favoriteFilter,selectedTags,sort])
  const loadMissing=useCallback(async()=>{const d=await api<{items:ImageItem[]}>('/api/picshelf/missing');setMissing(d.items)},[])
  const deleteAllMissing=async()=>{if(!missing.length||!window.confirm(`不足ファイル ${missing.length}件の登録情報を削除します。元画像ファイルは削除されません。よろしいですか？`))return;await run(async()=>{const d=await api<{deleted_count:number}>('/api/picshelf/missing/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:missing.map(item=>item.id)})});await Promise.all([loadMissing(),loadDashboard(),loadRoots()]);setNotice(`${d.deleted_count}件の不足ファイル情報を削除しました。`)})}
  const applyBulkEdit=async()=>{if(!selectedImageIds.length||(!bulkFavorite&&bulkTagIds.length===0&&bulkTagMode!=='replace'))return;await run(async()=>{const payload:Record<string,unknown>={ids:selectedImageIds};if(bulkFavorite)payload.is_favorite=bulkFavorite==='on';if(bulkTagIds.length||bulkTagMode==='replace'){payload.tag_ids=bulkTagIds;payload.tag_mode=bulkTagMode}const d=await api<{updated_count:number}>('/api/picshelf/images/bulk',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});setSelectedImageIds([]);setBulkFavorite('');setBulkTagIds([]);await Promise.all([loadImages(page),loadDashboard(),loadTags()]);setNotice(`${d.updated_count}件の画像を一括更新しました。`)})}
  const refresh=useCallback(async()=>{
    setError('')
    try{await Promise.all([loadRoots(),loadDirectories(),loadJobs(),loadHistory(),loadTags(),loadDashboard(),loadImages(1),loadMissing()])}
    catch(e){setError(e instanceof Error?e.message:'読み込みに失敗しました。')}
  },[loadRoots,loadDirectories,loadJobs,loadHistory,loadTags,loadDashboard,loadImages,loadMissing])
  useEffect(()=>{void api<{auth_required:boolean;authenticated:boolean}>('/api/picshelf/auth/status').then(s=>{setAuthRequired(s.auth_required);setAuthenticated(s.authenticated);if(s.authenticated)void refresh()}).catch(e=>{setAuthenticated(false);setError(e instanceof Error?e.message:'認証状態を確認できません。')})},[refresh])
  useEffect(()=>{if(!jobs.some(j=>running(j.status)))return;const t=window.setInterval(()=>{void Promise.all([loadJobs(),loadHistory(),loadRoots(),loadDashboard(),loadImages()])},2000);return()=>window.clearInterval(t)},[jobs,loadJobs,loadHistory,loadRoots,loadDashboard,loadImages])
  useEffect(()=>{if(selected){setEditTitle(selected.title||'');setEditDescription(selected.description||'');setDetailTagIds(selected.tags.map(t=>t.id))}},[selected])
  useEffect(()=>{if(view==='images')void loadImages(1)},[view,rootFilter,favoriteFilter,selectedTags,sort,loadImages])
  useEffect(()=>{if(view==='settings'){void api<Record<string,unknown>>('/api/picshelf/settings').then(setSettings).catch(e=>setError(String(e)));void api<{directory:string}>('/api/picshelf/obsidian/settings').then(d=>setObsidianDirectory(d.directory)).catch(e=>setError(String(e))) }},[view])
  useEffect(()=>{if(view==='obsidian')void api<{directory:string}>('/api/picshelf/obsidian/settings').then(d=>setObsidianDirectory(d.directory)).catch(e=>setError(String(e)))},[view])

  const run=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');setNotice('');try{await fn()}catch(e){setError(e instanceof Error?e.message:'処理に失敗しました。')}finally{setBusy(false);setUploading(false);setObsidianScanning(false)}}
  const startScan=async(rootId?:number)=>run(async()=>{await api('/api/picshelf/scan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(rootId?{root_id:rootId}:{})});await Promise.all([loadJobs(),loadHistory(),loadRoots()]);setNotice('スキャンを開始しました。')})
  const openImage=async(item:ImageItem)=>run(async()=>{const full=await api<ImageItem>(`/api/picshelf/images/${item.id}`);setSelected(full)})
  const toggleFavorite=async(item:ImageItem)=>run(async()=>{await api(`/api/picshelf/images/${item.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({is_favorite:!item.is_favorite})});await Promise.all([loadImages(page),loadDashboard()]);if(selected?.id===item.id)setSelected({...selected,is_favorite:!item.is_favorite})})
  const saveDetail=async()=>{if(!selected)return;await run(async()=>{await api(`/api/picshelf/images/${selected.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:editTitle,description:editDescription})});await api(`/api/picshelf/images/${selected.id}/tags`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({tag_ids:detailTagIds})});const fresh=await api<ImageItem>(`/api/picshelf/images/${selected.id}`);setSelected(fresh);await Promise.all([loadImages(),loadTags()]);setNotice('画像情報を保存しました。')})}
  const deleteRecord=async()=>{if(!selected||!window.confirm('ライブラリから登録情報を削除します。元画像ファイルは削除されません。よろしいですか？'))return;await run(async()=>{await api(`/api/picshelf/images/${selected.id}`,{method:'DELETE'});setSelected(null);await Promise.all([loadImages(),loadDashboard(),loadTags()]);setNotice('登録情報を削除しました。元画像は保持されています。')})}
  const submitSearch=(e:FormEvent)=>{e.preventDefault();void run(()=>loadImages(1))}
  const createTag=async(e:FormEvent)=>{e.preventDefault();await run(async()=>{await api('/api/picshelf/tags',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:tagName})});setTagName('');await loadTags()})}
  const renameTag=async(tag:Tag)=>{const name=window.prompt('新しいタグ名',tag.name);if(!name?.trim())return;await run(async()=>{await api(`/api/picshelf/tags/${tag.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});await loadTags()})}
  const deleteTag=async(tag:Tag)=>{if(!window.confirm(`タグ「${tag.name}」を削除しますか？`))return;await run(async()=>{await api(`/api/picshelf/tags/${tag.id}`,{method:'DELETE'});setSelectedTags(v=>v.filter(x=>x!==tag.id));await Promise.all([loadTags(),loadImages(1)])})}
  const upload=async(e:FormEvent)=>{e.preventDefault();if(!uploadFiles.length||!uploadRoot)return;await run(async()=>{setUploading(true);const form=new FormData();form.set('root_id',uploadRoot);form.set('relative_dir',uploadDirectory);uploadFiles.forEach(file=>form.append('files',file));const result=await api<{uploaded_count:number;failed_count:number;results:Array<{filename:string;success:boolean;message?:string}>}>('/api/picshelf/upload',{method:'POST',body:form});setUploadFiles([]);const input=document.getElementById('upload-files') as HTMLInputElement|null;if(input)input.value='';await Promise.all([loadImages(1),loadDashboard(),loadRoots(),loadDirectories()]);const failures=result.results.filter(item=>!item.success);setNotice(`${result.uploaded_count}件アップロードしました。${result.failed_count? ` ${result.failed_count}件失敗: ${failures.map(item=>item.filename+' ('+item.message+')').join('、')}`:''}`);setUploading(false)})}
  const saveObsidianDirectory=async(e:FormEvent)=>{e.preventDefault();await run(async()=>{const d=await api<{directory:string}>('/api/picshelf/obsidian/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({directory:obsidianDirectory})});setObsidianDirectory(d.directory);setNotice('Obsidianのディレクトリを保存しました。')})}
  const scanObsidian=async()=>{await run(async()=>{setObsidianScanning(true);const d=await api<{items:ObsidianPost[];errors:Array<{path:string;message:string}>}>('/api/picshelf/obsidian/scan',{method:'POST'});setObsidianPosts(d.items);setSelectedObsidian(d.items.filter(p=>p.imported_count<p.image_count).map(p=>p.path));setNotice(`${d.items.length}件のMarkdown、${d.items.reduce((n,p)=>n+p.image_count,0)}枚の画像を検出しました。${d.errors.length?` 読み込みエラー: ${d.errors.length}件`:''}`);setObsidianScanning(false)})}
  const importObsidian=async()=>{if(!selectedObsidian.length||!obsidianRoot)return;await run(async()=>{const d=await api<{results:Array<{path:string;title:string;imported_count:number;failed:Array<{message:string;url?:string}>}>}>('/api/picshelf/obsidian/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({paths:selectedObsidian,root_id:obsidianRoot,relative_dir:obsidianDestination,force_reimport:obsidianForceReimport})});const ok=d.results.reduce((n,r)=>n+r.imported_count,0);const failedItems=d.results.flatMap(r=>r.failed.map(f=>({path:r.path,message:f.message,url:f.url})));const failed=failedItems.length;const errorDetails=failedItems.slice(0,3).map(f=>`${f.path}: ${f.message}`).join(' / ');setNotice(`${ok}枚をインポートしました。${failed?` ${failed}件失敗しました。エラー: ${errorDetails}${failed>3?` （ほか${failed-3}件）`:''}`:''}`);await Promise.all([loadImages(1),loadDashboard(),loadTags(),loadRoots(),loadDirectories()]);const refreshed=await api<{items:ObsidianPost[]}>('/api/picshelf/obsidian/scan');setObsidianPosts(refreshed.items);setSelectedObsidian([])})}
  const imageList=useMemo(()=>images,[images])
  const popularTags=useMemo(()=>[...tags].sort((a,b)=>(b.image_count??0)-(a.image_count??0)||a.name.localeCompare(b.name,'ja')).slice(0,12),[tags])
  const filteredBulkTags=useMemo(()=>tags.filter(tag=>tag.name.toLocaleLowerCase().includes(bulkTagQuery.trim().toLocaleLowerCase())),[tags,bulkTagQuery])
  const activeJobs=jobs.filter(j=>running(j.status))
  const login=async(e:FormEvent)=>{e.preventDefault();await run(async()=>{await api('/api/picshelf/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:loginPassword})});setLoginPassword('');setAuthenticated(true);await refresh()})}
  const logout=async()=>{await run(async()=>{await api('/api/picshelf/auth/logout',{method:'POST'});setAuthenticated(false)})}

  if(authenticated===null)return <main className="auth-screen"><div className="auth-card"><h1>PicShelf</h1><p>接続を確認しています…</p></div></main>
  if(authRequired&&!authenticated)return <main className="auth-screen"><form className="auth-card" onSubmit={login}><p className="eyebrow">PERSONAL IMAGE LIBRARY</p><h1>PicShelf</h1><p>ライブラリにアクセスするにはパスワードを入力してください。</p>{error&&<p className="error-message">{error}</p>}<input type="password" autoComplete="current-password" value={loginPassword} onChange={e=>setLoginPassword(e.target.value)} placeholder="パスワード" required/><button className="primary-button" disabled={busy||!loginPassword}>ログイン</button></form></main>

  const ImageCards=({items}:{items:ImageItem[]})=><div className={layout==='grid'?'image-grid':'image-list'}>{items.map(item=><article className="image-card" key={item.id}>
    {view==='images'&&<label className="image-select-control"><input type="checkbox" checked={selectedImageIds.includes(item.id)} onChange={e=>setSelectedImageIds(old=>e.target.checked?[...old,item.id]:old.filter(id=>id!==item.id))}/>選択</label>}<button className="image-preview-button" onClick={()=>void openImage(item)} aria-label={item.filename+'の詳細'}>
      {item.thumbnail_url?<img src={item.thumbnail_url} alt={item.title||item.filename} loading="lazy"/>:<div className="image-placeholder">画像なし</div>}
    </button>
    <div className="image-card-caption"><strong title={item.title||item.filename}>{item.title||item.filename}</strong><span>{item.root_name} · {item.filename}</span>
      <div className="card-actions"><button className={item.is_favorite?'favorite-button active':'favorite-button'} onClick={()=>void toggleFavorite(item)}>{item.is_favorite?'★':'☆'}</button><button className="text-button" onClick={()=>void openImage(item)}>詳細</button></div>
      {item.tags?.length>0&&<div className="tag-chips">{item.tags.map(t=><span key={t.id}>{t.name}</span>)}</div>}
    </div></article>)}</div>

  return <main className="app-shell">
    <header className="app-header"><a className="brand" href="/react/PicShelf/">PicShelf</a><span className="brand-caption">PERSONAL IMAGE LIBRARY</span><span className="header-spacer"/><button className="subtle-button" onClick={()=>void refresh()}>再読み込み</button>{authRequired&&<button className="subtle-button" onClick={()=>void logout()}>ログアウト</button>}</header>
    <div className="app-layout">
      <aside className="sidebar"><nav>{views.map(v=><button key={v.id} className={view===v.id?'nav-item active':'nav-item'} onClick={()=>setView(v.id)}><span>{v.icon}</span>{v.label}{v.id==='missing'&&dashboard?.stats.missing? <small>{dashboard.stats.missing}</small>:null}</button>)}</nav>
        <div className="sidebar-footer"><span className="connection-dot"/>PersonalHub 接続</div>
      </aside>
      <section className="main-content">
        {error&&<div className="alert error-message" role="alert">{error}<button onClick={()=>setError('')}>×</button></div>}
        {notice&&<div className="alert success-message">{notice}<button onClick={()=>setNotice('')}>×</button></div>}
        {view==='dashboard'&&<><div className="page-heading"><div><p className="eyebrow">OVERVIEW</p><h1>ダッシュボード</h1><p>画像ライブラリの状況を確認できます。</p></div><button className="primary-button" onClick={()=>void startScan()} disabled={activeJobs.length>0}>すべてスキャン</button></div>
          <div className="stats-grid">{[['登録画像',dashboard?.stats.total??0],['利用可能',dashboard?.stats.existing??0],['お気に入り',dashboard?.stats.favorites??0],['不足ファイル',dashboard?.stats.missing??0]].map(([label,value])=><div className="stat-card" key={String(label)}><span>{label}</span><strong>{Number(value).toLocaleString('ja-JP')}</strong></div>)}</div>
          <section className="content-panel"><div className="section-heading"><h2>画像フォルダ</h2><button className="text-button" onClick={()=>setView('settings')}>設定を見る</button></div>{roots.map(r=><div className="root-row" key={r.id}><div><strong>{r.name}</strong><small>{r.path}</small><small>{r.existing_count.toLocaleString()} 枚</small></div><button className="small-button" disabled={!r.available||activeJobs.some(j=>j.root_id===r.id)} onClick={()=>void startScan(r.id)}>スキャン</button></div>)}</section>
          {activeJobs.length>0&&<section className="content-panel"><h2>スキャン進捗</h2>{activeJobs.map(j=><div className="job-row" key={j.root_id}><strong>{j.root_name}</strong><span>{j.files_found.toLocaleString()} 件検出 · {j.message}</span><div className="progress-track"><i/></div></div>)}</section>}
          <section className="content-panel"><div className="section-heading"><h2>最近追加した画像</h2><button className="text-button" onClick={()=>setView('images')}>すべて見る</button></div><ImageCards items={dashboard?.recent||[]}/></section>
          <section className="content-panel"><div className="section-heading"><h2>お気に入り</h2><button className="text-button" onClick={()=>{setFavoriteFilter(true);setView('images')}}>一覧を見る</button></div><ImageCards items={dashboard?.favorites||[]}/></section>
        </>}
        {view==='images'&&<><div className="page-heading"><div><p className="eyebrow">LIBRARY</p><h1>画像一覧</h1><p>{pageData?.pagination.total.toLocaleString('ja-JP')??0} 件の画像</p></div><div className="view-toggle"><button className={layout==='grid'?'active':''} onClick={()=>setLayout('grid')}>グリッド</button><button className={layout==='list'?'active':''} onClick={()=>setLayout('list')}>リスト</button></div></div>
          <form className="filter-panel" onSubmit={submitSearch}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ファイル名・タイトル・説明を検索"/><select value={rootFilter} onChange={e=>{setRootFilter(e.target.value)}}><option value="">すべてのフォルダ</option>{roots.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select><select value={sort} onChange={e=>{setSort(e.target.value)}}><option value="date_desc">更新日が新しい順</option><option value="date_asc">更新日が古い順</option><option value="name_asc">名前順</option><option value="name_desc">名前（逆順）</option><option value="size_desc">サイズが大きい順</option><option value="size_asc">サイズが小さい順</option></select><button className="primary-button" type="submit">検索</button><button type="button" className={favoriteFilter?'filter-button active':'filter-button'} onClick={()=>{setFavoriteFilter(v=>!v)}}>★ お気に入り</button></form>
          {popularTags.length>0&&<div className="filter-tags"><span className="filter-tags-label">人気のタグ</span>{popularTags.map(t=><button key={t.id} title={`${t.image_count??0}枚`} className={selectedTags.includes(t.id)?'tag-filter active':'tag-filter'} onClick={()=>{setSelectedTags(old=>old.includes(t.id)?old.filter(x=>x!==t.id):[...old,t.id])}}>{t.name}<small>{t.image_count??0}</small></button>)}</div>}
          {selectedImageIds.length>0&&<div className="bulk-toolbar content-panel"><div className="bulk-toolbar-heading"><strong>{selectedImageIds.length}件選択中</strong><button className="text-button" onClick={()=>setSelectedImageIds(selectedImageIds.length===images.length?[]:images.map(item=>item.id))}>{selectedImageIds.length===images.length?'選択解除':'このページを全選択'}</button></div><label>お気に入り<select value={bulkFavorite} onChange={e=>setBulkFavorite(e.target.value)}><option value="">変更しない</option><option value="on">お気に入りにする</option><option value="off">お気に入り解除</option></select></label><label>タグ操作<select value={bulkTagMode} onChange={e=>setBulkTagMode(e.target.value as 'add'|'remove'|'replace')}><option value="add">追加</option><option value="remove">解除</option><option value="replace">置き換え</option></select></label><div className="bulk-tag-picker"><input className="bulk-tag-search" type="search" value={bulkTagQuery} onChange={e=>setBulkTagQuery(e.target.value)} placeholder="タグを検索…" aria-label="一括操作のタグを検索"/><div className="bulk-tag-options">{filteredBulkTags.map(tag=><label key={tag.id}><input type="checkbox" checked={bulkTagIds.includes(tag.id)} onChange={e=>setBulkTagIds(old=>e.target.checked?[...old,tag.id]:old.filter(id=>id!==tag.id))}/><span>{tag.name}</span><small>{tag.image_count??0}</small></label>)}{filteredBulkTags.length===0&&<span className="bulk-tag-empty">一致するタグがありません。</span>}</div><small className="bulk-tag-selected">{bulkTagIds.length}個のタグを選択中</small></div><button className="primary-button" disabled={!selectedImageIds.length||(!bulkFavorite&&bulkTagIds.length===0&&bulkTagMode!=='replace')||busy} onClick={()=>void applyBulkEdit()}>選択した画像を一括更新</button></div>}
          <ImageCards items={imageList}/>{!images.length&&<div className="empty-state">条件に一致する画像がありません。</div>}
          {pageData&&pageData.pagination.total_pages>1&&<div className="pagination"><button disabled={page<=1} onClick={()=>void loadImages(page-1)}>前へ</button><span>{page} / {pageData.pagination.total_pages}</span><button disabled={page>=pageData.pagination.total_pages} onClick={()=>void loadImages(page+1)}>次へ</button></div>}
        </>}
        {view==='upload'&&<><div className="page-heading"><div><p className="eyebrow">IMPORT</p><h1>アップロード</h1><p>環境変数で指定した親フォルダと、その配下のディレクトリから保存先を選択できます。</p></div></div><form className="content-panel upload-panel" onSubmit={upload}><label>親フォルダ<select required value={uploadRoot} onChange={e=>{setUploadRoot(e.target.value);setUploadDirectory('.')}}><option value="">親フォルダを選択</option>{roots.filter(r=>r.available).map(r=><option key={r.id} value={r.id}>{r.name} — {r.path}</option>)}</select></label><label>保存先ディレクトリ<select required value={uploadDirectory} onChange={e=>setUploadDirectory(e.target.value)} disabled={!uploadRoot}><option value="">ディレクトリを選択</option>{directories.filter(d=>String(d.root_id)===uploadRoot).map(d=><option key={d.root_id+':'+d.relative_path} value={d.relative_path||'.'}>{d.relative_path? '　'.repeat(Math.max(0,d.depth-1))+d.relative_path:'（親フォルダ直下）'}</option>)}</select></label><label>画像ファイル（複数選択可）<input id="upload-files" type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp,image/bmp,image/tiff" required onChange={(e:ChangeEvent<HTMLInputElement>)=>setUploadFiles(Array.from(e.target.files||[]))}/></label>{uploadFiles.length>0&&<div className="selected-files"><strong>{uploadFiles.length}ファイル選択中 · 合計 {formatSize(uploadFiles.reduce((sum,file)=>sum+file.size,0))}</strong>{uploadFiles.map((file,index)=><span key={index}>{file.name} · {formatSize(file.size)}</span>)}</div>}{(uploadFiles.length>20||uploadFiles.some(file=>file.size>100*1024*1024))&&<p className="upload-warning">{uploadFiles.length>20?'一度に選択できるのは20ファイルまでです。':''}{uploadFiles.some(file=>file.size>100*1024*1024)?' 100MBを超えるファイルが含まれています。':''}</p>}<p className="muted">対応形式: JPEG、PNG、GIF、WebP、BMP、TIFF。1回につき最大20ファイル、1ファイル100MBまでです。既存ファイルは上書きせず、同名の場合は連番を付けます。</p><button className="primary-button" disabled={!uploadFiles.length||uploadFiles.length>20||uploadFiles.some(file=>file.size>100*1024*1024)||!uploadRoot||!uploadDirectory||uploading||busy}>{uploading?'アップロード中…':`${uploadFiles.length||''}件をアップロード`}</button></form></>}
        {view==='obsidian'&&<><div className="page-heading"><div><p className="eyebrow">OBSIDIAN CLIPPER</p><h1>Obsidianインポート</h1><p>Web Clipperで保存したMarkdownからXの画像を取得します。</p></div></div>
          <div className="content-panel"><div className="section-heading"><h2>登録済みディレクトリ</h2><button className="text-button" onClick={()=>setView('settings')}>設定を変更</button></div><p className="muted">{obsidianDirectory||'未設定です。設定画面からMarkdownディレクトリを登録してください。'}</p></div>
          <div className="content-panel"><div className="section-heading"><h2>Markdownをスキャン</h2><button className="primary-button" onClick={()=>void scanObsidian()} disabled={busy||obsidianScanning||!obsidianDirectory}>{obsidianScanning?'スキャン中…':'再スキャン'}</button></div><p className="muted">pbs.twimg.comの画像URLを抽出します。画像の取得前に対象投稿を確認できます。</p>{obsidianPosts.length>0&&<><div className="section-heading"><strong>{obsidianPosts.length}件の投稿 · {obsidianPosts.reduce((n,p)=>n+p.image_count,0)}枚 · {selectedObsidian.length}件選択中</strong><div className="button-row"><button className="text-button" onClick={()=>setSelectedObsidian(obsidianPosts.map(p=>p.path))}>全選択</button><button className="text-button" onClick={()=>setSelectedObsidian([])}>選択解除</button><button className="text-button" onClick={()=>setSelectedObsidian(obsidianPosts.filter(p=>p.imported_count<p.image_count).map(p=>p.path))}>未取得を選択</button></div></div>{obsidianPosts.map(post=><label className="obsidian-post" key={post.path}><input type="checkbox" checked={selectedObsidian.includes(post.path)} onChange={e=>setSelectedObsidian(old=>e.target.checked?[...old,post.path]:old.filter(x=>x!==post.path))}/><span className="obsidian-post-info"><strong>{post.title}</strong><small>{post.path} · {post.image_count}枚 · 取得済み {post.imported_count}/{post.image_count}</small><small>{post.tags.join(' · ')}</small></span><a href={post.source} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()}>投稿</a></label>)}</>}{!obsidianPosts.length&&<div className="empty-state">まだスキャンしていません。</div>}</div>
          <div className="content-panel upload-panel"><h2>選択した投稿をインポート</h2><label>保存先の親フォルダ<select value={obsidianRoot} onChange={e=>setObsidianRoot(e.target.value)}><option value="">選択してください</option>{roots.filter(r=>r.available).map(r=><option key={r.id} value={r.id}>{r.name} — {r.path}</option>)}</select></label><label>保存先ディレクトリ<input value={obsidianDestination} onChange={e=>setObsidianDestination(e.target.value)} /></label><p className="muted">投稿ごとにサブフォルダを作成します。タイトル・説明・投稿URL・投稿日・タグも画像情報に反映します。</p><label className="checkbox-label"><input type="checkbox" checked={obsidianForceReimport} onChange={e=>setObsidianForceReimport(e.target.checked)}/>取得済み画像も再ダウンロードする（既存画像・DBレコードは残します）</label><button className="primary-button" onClick={()=>void importObsidian()} disabled={busy||!selectedObsidian.length||!obsidianRoot||!obsidianDestination.trim()}>{selectedObsidian.length}件の投稿をインポート</button></div>
        </>}
        {view==='tags'&&<><div className="page-heading"><div><p className="eyebrow">ORGANIZE</p><h1>タグ管理</h1><p>画像をタグで分類し、複数タグのAND検索に利用できます。</p></div></div><form className="inline-form content-panel" onSubmit={createTag}><input value={tagName} onChange={e=>setTagName(e.target.value)} placeholder="新しいタグ名" maxLength={80}/><button className="primary-button" disabled={!tagName.trim()}>タグを作成</button></form><div className="content-panel">{tags.length?tags.map(t=><div className="tag-row" key={t.id}><span className="tag-pill"># {t.name}</span><small>{t.image_count??0} 枚</small><span className="header-spacer"/><button className="small-button" onClick={()=>void renameTag(t)}>名前変更</button><button className="danger-button" onClick={()=>void deleteTag(t)}>削除</button></div>):<div className="empty-state">タグはまだありません。</div>}</div></>}
        {view==='missing'&&<><div className="page-heading"><div><p className="eyebrow">FILE STATUS</p><h1>不足ファイル</h1><p>元画像が見つからない登録情報です。元画像自体は削除されていません。</p></div><div className="heading-actions"><button className="small-button" onClick={()=>void startScan()}>再スキャン</button><button className="danger-button" disabled={!missing.length||busy} onClick={()=>void deleteAllMissing()}>不足ファイルを一括削除（{missing.length}）</button></div></div><div className="content-panel">{missing.length?missing.map(item=><div className="missing-row" key={item.id}><div><strong>{item.title||item.filename}</strong><small>{item.root_name} · {item.relative_path}</small></div><span>未検出</span></div>):<div className="empty-state">不足ファイルはありません。</div>}</div></>}
        {view==='settings'&&<><div className="page-heading"><div><p className="eyebrow">CONFIGURATION</p><h1>設定</h1><p>PersonalHubとPicShelfの構成情報を確認できます。</p></div></div><div className="content-panel"><h2>画像フォルダ</h2>{roots.map(r=><div className="setting-row" key={r.id}><div><strong>{r.name}</strong><small>{r.path}</small></div><span className={r.available?'state-ok':'state-error'}>{r.available?'利用可能':'アクセス不可'}</span><span>{r.existing_count} / {r.image_count} 枚</span></div>)}</div><div className="content-panel"><h2>Obsidian連携</h2><form className="upload-panel" onSubmit={saveObsidianDirectory}><label>Markdownディレクトリ<input value={obsidianDirectory} onChange={e=>setObsidianDirectory(e.target.value)} placeholder="D:\\Obsidian\\Vault\\Clips\\Twitter"/></label><p className="muted">Obsidian Web Clipperで保存したMarkdownの親ディレクトリを指定します。サブディレクトリも再帰的に検索します。PersonalHubを実行しているPCからアクセスできるパスを指定してください。</p><button className="primary-button" disabled={busy||!obsidianDirectory.trim()}>ディレクトリを保存</button></form></div><div className="content-panel"><h2>アプリケーション</h2>{settings&&Object.entries(settings).map(([k,v])=><div className="setting-row" key={k}><strong>{k}</strong><span>{Array.isArray(v)?v.join(', '):String(v)}</span></div>)}<p className="muted">画像フォルダやDBのパスはPersonalHubの環境変数で管理します。この画面から元フォルダのパスを変更することはありません。</p></div><div className="content-panel"><h2>スキャン履歴・状態</h2>{history.map(h=><div className="setting-row" key={h.id}><div><strong>{h.root_name}</strong><small>{h.started_at} → {h.finished_at||'実行中'}</small></div><span>{h.status}</span><span>追加 {h.added_count} · 更新 {h.updated_count} · 不足 {h.missing_count} · エラー {h.error_count}</span></div>)}{!history.length&&<p className="muted">スキャン履歴はありません。</p>}</div></>}
      </section>
    </div>
    {selected&&<div className="detail-backdrop" onClick={()=>setSelected(null)}><section className="detail-dialog" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}><div className="detail-header"><h2>画像の詳細</h2><button className="subtle-button" onClick={()=>setSelected(null)}>閉じる</button></div>{selected.file_url&&<img className="detail-image" src={selected.file_url} alt={selected.filename}/>}<div className="detail-meta"><span>{selected.filename}</span><span>{selected.root_name} / {selected.relative_path}</span><span>{formatSize(selected.file_size)} · {selected.width||'—'} × {selected.height||'—'}</span></div><label>タイトル<input value={editTitle} onChange={e=>setEditTitle(e.target.value)} placeholder="タイトル"/></label><label>説明<textarea value={editDescription} onChange={e=>setEditDescription(e.target.value)} rows={3}/></label><label>タグ</label><div className="detail-tag-options">{tags.map(t=><label key={t.id}><input type="checkbox" checked={detailTagIds.includes(t.id)} onChange={e=>setDetailTagIds(old=>e.target.checked?[...old,t.id]:old.filter(x=>x!==t.id))}/>{t.name}</label>)}</div><div className="detail-actions"><button className="primary-button" onClick={()=>void saveDetail()} disabled={busy}>変更を保存</button><button className="small-button" onClick={()=>void toggleFavorite(selected)}>{selected.is_favorite?'★ お気に入り解除':'☆ お気に入り'}</button><button className="danger-button" onClick={()=>void deleteRecord()}>登録情報を削除</button></div></section></div>}
    <footer className="app-footer">PicShelf · Powered by PersonalHub</footer>
  </main>
}
export default App
