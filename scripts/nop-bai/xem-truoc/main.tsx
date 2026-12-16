// Khung bản thử: thanh công cụ (đổi vai Học sinh ↔ Thầy, giả lập mất mạng) + đúng màn của học sinh (trang Buổi) và màn Trả bài (Thầy chấm).
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import '../../../src/index.css'
import '../../../src/class-social/classSocial.css'
import ClassSocialLayout from '../../../src/class-social/ClassSocialLayout'
import ClassSessionPage from '../../../src/class-social/classes/ClassSessionPage'
import ThreadPage from '../../../src/learning-thread/ThreadPage'
import { CLASS_ID, USER_ID, TEACHER_ID, getRole, setRole, setFail, getFail, allThreadIds, resetAll } from './supabase-gia'
import './khung.css'

function App() {
  const [role, setR] = useState(getRole())
  const [thread, setThread] = useState<string | null>(null)
  const [fail, setF] = useState(getFail())
  const [, bump] = useState(0)
  const me = role === 'student'
    ? { role: 'student' as const, userId: USER_ID, studentId: null, name: 'Học sinh thử', email: null, avatarUrl: null, level: null, enrolledAt: null, htMember: false, isTeacher: false }
    : { role: 'teacher' as const, userId: TEACHER_ID, studentId: null, name: 'Thầy', email: null, avatarUrl: null, level: null, enrolledAt: null, htMember: false, isTeacher: true }
  const switchTo = (r: 'student' | 'teacher') => { setRole(r); setR(r); setThread(null) }
  const threads = allThreadIds()
  return (
    <>
      <div className="xt-bar" data-testid="bar">
        <strong>BẢN THỬ</strong>
        <span className="xt-note">máy chủ giả trong trình duyệt · không lưu gì lên máy chủ thật · tải lại trang = làm lại từ đầu</span>
        <nav aria-label="Vai">
          <button type="button" className={role === 'student' ? 'on' : ''} onClick={() => switchTo('student')} data-testid="role-student">Học sinh</button>
          <button type="button" className={role === 'teacher' ? 'on' : ''} onClick={() => switchTo('teacher')} data-testid="role-teacher">Thầy</button>
        </nav>
        <label title="Thử lỗi mạng: lần tải tệp / nộp bài kế tiếp sẽ báo mất mạng">
          Giả lập mất mạng:
          <select value={fail} onChange={e => { setF(e.target.value as never); setFail(e.target.value as never) }} data-testid="fail">
            <option value="">không</option>
            <option value="upload">lúc tải tệp (1 lần)</option>
            <option value="truoc">lúc nộp, TRƯỚC khi máy chủ nhận (1 lần)</option>
            <option value="sau">lúc nộp, SAU khi máy chủ đã lưu (1 lần)</option>
          </select>
        </label>
        <button type="button" onClick={() => { resetAll(); setThread(null); bump(x => x + 1) }}>Làm lại từ đầu</button>
      </div>
      <ClassSocialLayout me={me} section={null} onSection={() => {}}>
        {thread
          ? <ThreadPage key={thread + role} threadId={thread} isTeacher={role === 'teacher'} onBack={() => setThread(null)} />
          : role === 'teacher'
            ? (
              <div className="cs-col cs-home" data-testid="teacher-home">
                <h2>Hàng đợi Trả bài</h2>
                {threads.length === 0 ? <p>Chưa có bài nộp. Đổi sang vai Học sinh để nộp bài thử.</p>
                  : <ul>{threads.map(t => <li key={t.id}><button type="button" className="cs-btn" onClick={() => setThread(t.id)} data-testid="open-thread">{t.label}</button></li>)}</ul>}
              </div>
            )
            : <ClassSessionPage key={role + bump.length} classId={CLASS_ID} sessionNo={1} onBackToClass={() => {}} onOpenSession={() => {}} onOpenThread={setThread} />}
      </ClassSocialLayout>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
