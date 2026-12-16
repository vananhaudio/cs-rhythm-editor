// Chọn / chụp ảnh và ghi âm / chọn tệp âm thanh cho bài trả — điều khiển từ ngoài (files do StudentComposer giữ).
// Mọi tệp đều NGHE LẠI / XEM LẠI được, thay thế hoặc xoá trước khi nộp. Lỗi quyền camera/micro → lời hướng dẫn, không bí đường:
// luôn còn nút chọn tệp có sẵn.
import { useEffect, useRef, useState } from 'react'
import { SILENT_RMS, canCamera, canRecord, listMics, micErrorText, startRecording, toDraft, type MicInfo, type RecorderHandle } from './mediaCapture'
import CameraCapture from './CameraCapture'
import { MAX_AUDIO_MS, MAX_IMAGES, fmtDuration, fmtSize, type DraftFile } from './mediaModel'

export default function MediaPicker({ allow, files, usedSlots, disabled, onAdd, onRemove }: {
  allow: { image: boolean; audio: boolean }
  files: DraftFile[]
  /** slot đang bị giữ (tệp hiện có + tệp chờ xoá ở máy chủ) */
  usedSlots: number[]
  disabled?: boolean
  onAdd: (f: DraftFile) => void
  onRemove: (f: DraftFile) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [rec, setRec] = useState<{ ms: number } | null>(null)
  const [level, setLevel] = useState(0)
  const [quiet, setQuiet] = useState(false)          // đang ghi mà chưa có tiếng
  const [micLabel, setMicLabel] = useState('')
  const [mics, setMics] = useState<MicInfo[]>([])
  const [micId, setMicId] = useState('')
  const [camOpen, setCamOpen] = useState(false)
  const [silentNote, setSilentNote] = useState<string | null>(null)
  const heard = useRef(false)
  const handle = useRef<RecorderHandle | null>(null)
  const images = files.filter(f => f.kind === 'image'), audio = files.find(f => f.kind === 'audio')
  const recordable = allow.audio && canRecord()
  const cameraOk = allow.image && canCamera()
  useEffect(() => { if (recordable) void listMics().then(setMics) }, [recordable])
  useEffect(() => () => { handle.current?.cancel() }, [])

  async function add(list: FileList | File[] | null, replace?: DraftFile) {
    if (!list || !list.length) return
    setError(null); setBusy(true)
    let have = replace ? files.filter(f => f.id !== replace.id) : files
    let slots = usedSlots
    let removedReplace = false
    for (const file of Array.from(list)) {
      const r = await toDraft(file, file.name || 'tep', have, allow, slots)
      if (!r.ok) { setError(r.error); continue }
      if (replace && !removedReplace) { onRemove(replace); removedReplace = true }
      if (r.file.kind === 'audio') { const old = have.find(f => f.kind === 'audio'); if (old && old.id !== replace?.id) { onRemove(old); have = have.filter(f => f.id !== old.id) } }
      onAdd(r.file); have = [...have, r.file]; slots = [...slots, r.file.slot]
    }
    setBusy(false)
  }

  async function startRec() {
    setError(null); setSilentNote(null); setLevel(0); setQuiet(false); heard.current = false
    try {
      handle.current = await startRecording(ms => { setRec({ ms }); if (ms > 2000 && !heard.current) setQuiet(true) }, {
        deviceId: micId || undefined,
        onLevel: (lv, rms) => { setLevel(lv); if (rms >= SILENT_RMS) { heard.current = true; setQuiet(false) } },
      })
      const usedMic = handle.current.micLabel
      setMicLabel(usedMic)
      void listMics().then(setMics)     // sau khi cấp quyền mới có tên micro
      setRec({ ms: 0 })
      const out = await handle.current.done
      handle.current = null; setRec(null); setQuiet(false)
      if (!out) return
      if (out.silent) setSilentNote(`Bản ghi gần như KHÔNG có tiếng (micro: ${usedMic}). Hãy kiểm tra micro đã bật/cắm đúng chưa${mics.length > 1 ? ', hoặc chọn micro khác' : ''}, rồi bấm «Ghi âm lại». Bạn vẫn có thể gửi nếu đúng là muốn vậy.`)
      setBusy(true)
      const have = files.filter(f => f.kind !== 'audio')
      const old = files.find(f => f.kind === 'audio')
      const r = await toDraft(out.blob, 'ghi-am', have, allow, usedSlots.filter(s => s !== old?.slot), out.durationMs)
      setBusy(false)
      if (!r.ok) { setError(r.error); return }
      if (old) onRemove(old)
      onAdd(r.file)
    } catch (e) { handle.current = null; setRec(null); setBusy(false); setError(micErrorText(e)) }
  }

  const off = disabled || busy || !!rec
  return (
    <div className="lt-media" aria-label="Ảnh và âm thanh đính kèm">
      {(allow.image || allow.audio) && (
        <div className="lt-media-actions" role="group" aria-label="Thêm tệp">
          {allow.image && <>
            {cameraOk
              ? <button type="button" className="lt-btn" disabled={off || images.length >= MAX_IMAGES} onClick={() => setCamOpen(true)} data-testid="lt-cam"><span aria-hidden="true">📷</span> Chụp ảnh</button>
              : (
                /* thiết bị không mở được camera bằng trình duyệt: dùng camera hệ thống qua ô chọn tệp (điện thoại); máy tính không có camera → báo rõ */
                <label className={'lt-btn' + (off || images.length >= MAX_IMAGES ? ' is-disabled' : '')}>
                  <span aria-hidden="true">📷</span> Chụp ảnh
                  <input type="file" accept="image/*" capture="environment" hidden disabled={off || images.length >= MAX_IMAGES} data-testid="lt-cam"
                    onChange={e => { void add(e.target.files); e.target.value = '' }} />
                </label>
              )}
            <label className={'lt-btn' + (off || images.length >= MAX_IMAGES ? ' is-disabled' : '')}>
              <span aria-hidden="true">🖼</span> Chọn ảnh
              <input type="file" accept="image/*" multiple hidden disabled={off || images.length >= MAX_IMAGES} data-testid="lt-pick-img"
                onChange={e => { void add(e.target.files); e.target.value = '' }} />
            </label>
          </>}
          {allow.audio && <>
            {recordable && !rec && mics.length > 1 && (
              <select className="lt-mic" value={micId} onChange={e => setMicId(e.target.value)} disabled={off} aria-label="Chọn micro" data-testid="lt-mic">
                <option value="">Micro mặc định</option>
                {mics.map(m => <option key={m.deviceId} value={m.deviceId}>{m.label}</option>)}
              </select>
            )}
            {recordable && !rec && <button type="button" className="lt-btn" disabled={off} onClick={() => void startRec()} data-testid="lt-rec"><span aria-hidden="true">🎙</span> {audio ? 'Ghi âm lại' : 'Ghi âm'}</button>}
            <label className={'lt-btn' + (off ? ' is-disabled' : '')}>
              <span aria-hidden="true">🎵</span> {audio ? 'Đổi tệp âm thanh' : 'Chọn tệp âm thanh'}
              <input type="file" accept="audio/*,.m4a,.mp3,.wav,.aac,.ogg,.webm" hidden disabled={off} data-testid="lt-pick-audio"
                onChange={e => { void add(e.target.files); e.target.value = '' }} />
            </label>
          </>}
        </div>
      )}
      <p className="lt-note" style={{ margin: 0 }}>
        {allow.image && `Tối đa ${MAX_IMAGES} ảnh`}{allow.image && allow.audio && ' · '}{allow.audio && 'Ghi âm tối đa 5 phút, tệp tối đa 20 MB'}
      </p>
      {rec && (
        <div className="lt-rec" role="status" aria-live="polite">
          <span className="lt-rec-dot" aria-hidden="true" /> Đang ghi âm {fmtDuration(rec.ms)} / {fmtDuration(MAX_AUDIO_MS)}
          <span className="lt-meter" role="meter" aria-label="Mức âm thanh từ micro" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)} data-testid="lt-meter" data-level={level.toFixed(2)}>
            <span className="lt-meter-fill" style={{ width: `${Math.round(level * 100)}%` }} />
          </span>
          <span className="lt-rec-mic">Micro: {micLabel || '…'}</span>
          {quiet && <span className="lt-rec-warn" role="alert" data-testid="lt-quiet">Chưa nghe thấy tiếng — hãy nói/đàn thử, hoặc kiểm tra micro.</span>}
          <button type="button" className="lt-btn is-primary" onClick={() => handle.current?.stop()} data-testid="lt-rec-stop">Dừng</button>
          <button type="button" className="lt-btn is-ghost" onClick={() => handle.current?.cancel()}>Bỏ</button>
        </div>
      )}
      {silentNote && <p className="lt-error" role="alert" data-testid="lt-silent">{silentNote}</p>}
      {camOpen && <CameraCapture onClose={() => setCamOpen(false)} onUse={f => { setCamOpen(false); void add([f]) }} />}
      {busy && <p className="lt-note" role="status">Đang xử lý tệp…</p>}
      {error && <p className="lt-error" role="alert">{error}</p>}
      {files.length > 0 && (
        <ul className="lt-media-list" aria-label="Tệp đã chọn">
          {images.map((f, i) => (
            <li key={f.id} className="lt-media-item is-image">
              <img src={f.previewUrl} alt={`Ảnh ${i + 1}`} />
              <div className="lt-media-meta">
                <span>Ảnh {i + 1} · {fmtSize(f.size)}{f.uploaded ? ' · đã tải lên' : ''}</span>
                <span className="lt-media-btns">
                  <label className={'lt-link-btn' + (off ? ' is-disabled' : '')}>Thay
                    <input type="file" accept="image/*" hidden disabled={off} onChange={e => { void add(e.target.files, f); e.target.value = '' }} />
                  </label>
                  <button type="button" className="lt-link-btn" disabled={disabled || !!rec} onClick={() => onRemove(f)} aria-label={`Xoá ảnh ${i + 1}`}>Xoá</button>
                </span>
              </div>
            </li>
          ))}
          {audio && (
            <li key={audio.id} className="lt-media-item is-audio">
              <audio controls preload="metadata" src={audio.previewUrl} aria-label="Nghe lại bản ghi âm" />
              <div className="lt-media-meta">
                <span>Âm thanh {fmtDuration(audio.durationMs) && `· ${fmtDuration(audio.durationMs)} `}· {fmtSize(audio.size)}{audio.uploaded ? ' · đã tải lên' : ''}</span>
                <span className="lt-media-btns">
                  <button type="button" className="lt-link-btn" disabled={disabled || !!rec} onClick={() => onRemove(audio)} aria-label="Xoá bản ghi âm">Xoá</button>
                </span>
              </div>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
