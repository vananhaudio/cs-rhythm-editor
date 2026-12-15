import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import type { User } from '@supabase/supabase-js'

export default function DeleteAccountPage() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  useEffect(() => {
    let alive = true
    supabase.auth.getSession()
      .then(({ data: { session } }) => {
        if (!alive) return
        setUser(session?.user ?? null)
      })
      .catch((err: any) => {
        console.error('Tải session xóa tài khoản lỗi:', err?.message ?? err)
        if (alive) setError('Không tải được phiên đăng nhập. Vui lòng thử lại.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => { alive = false }
  }, [])

  const handleDeleteAccount = async () => {
    setDeleting(true)
    setError('')
    try {
      // Dọn tệp bài nộp (ảnh/ghi âm) trong kho riêng tư trước — kho không tự xoá theo tài khoản. Lỗi không chặn việc xoá tài khoản.
      try { const { purgeMySubmissionFiles } = await import('./learning-thread/mediaApi'); await purgeMySubmissionFiles() } catch { /* bỏ qua */ }
      const { error: rpcError } = await supabase.rpc('delete_my_account')
      if (rpcError) {
        console.error('Xóa tài khoản lỗi:', rpcError.message)
        setError('Không xóa được tài khoản. Vui lòng thử lại hoặc liên hệ vananhaudio@gmail.com.')
        setDeleting(false)
        return
      }

      try {
        await supabase.auth.signOut()
      } catch (signOutError) {
        console.error('Đăng xuất sau xóa tài khoản lỗi:', signOutError)
      }
      setShowConfirm(false)
      setDeleting(false)
      setUser(null)
      setSuccess(true)
      window.setTimeout(() => { window.location.href = '/' }, 1200)
    } catch (err: any) {
      console.error('Xóa tài khoản lỗi:', err?.message ?? err)
      setError('Không xóa được tài khoản. Vui lòng kiểm tra mạng và thử lại.')
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#F4F4F5',
        fontFamily: 'Inter, sans-serif',
      }}>
        <div>Đang tải...</div>
      </div>
    )
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#F4F4F5',
      padding: 24,
      fontFamily: 'Inter, sans-serif',
    }}>
      <div style={{
        background: 'white',
        borderRadius: 12,
        padding: 32,
        maxWidth: 500,
        boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
        textAlign: 'center',
      }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: '#1F2937', margin: '0 0 16px 0' }}>
          Xóa tài khoản
        </h1>

        {user ? (
          <>
            <p style={{ color: '#6B7280', fontSize: 16, marginBottom: 24, lineHeight: 1.6 }}>
              Bạn sắp xóa tài khoản: <strong>{user.email}</strong>
            </p>

            <div style={{
              background: '#FEF3C7',
              border: '1px solid #FCD34D',
              borderRadius: 8,
              padding: 16,
              marginBottom: 24,
              textAlign: 'left',
              fontSize: 15,
              color: '#92400E',
            }}>
              <strong>Cảnh báo:</strong> Hành động này sẽ:
              <ul style={{ margin: '8px 0 0 0', paddingLeft: 24 }}>
                <li>Xóa tài khoản đăng nhập</li>
                <li>Xóa dữ liệu cá nhân và dữ liệu học tập theo backend hiện tại</li>
                <li>Không thể hoàn tác</li>
              </ul>
            </div>

            {error && (
              <div style={{
                background: '#FEE2E2',
                border: '1px solid #FECACA',
                borderRadius: 8,
                padding: 12,
                color: '#DC2626',
                fontSize: 15,
                marginBottom: 16,
              }}>
                {error}
              </div>
            )}

            {success ? (
              <div style={{
                background: '#D1FAE5',
                border: '1px solid #86EFAC',
                borderRadius: 8,
                padding: 12,
                color: '#047857',
                fontSize: 15,
                marginBottom: 16,
              }}>
                Tài khoản đã xóa thành công. Đang chuyển hướng...
              </div>
            ) : (
              <button
                onClick={() => { setError(''); setShowConfirm(true) }}
                disabled={deleting}
                style={{
                  background: '#DC2626',
                  color: 'white',
                  border: 'none',
                  borderRadius: 8,
                  padding: '12px 24px',
                  fontSize: 16,
                  fontWeight: 600,
                  cursor: deleting ? 'not-allowed' : 'pointer',
                  opacity: deleting ? 0.6 : 1,
                  width: '100%',
                }}
              >
                {deleting ? 'Đang xóa...' : 'Xóa tài khoản vĩnh viễn'}
              </button>
            )}

            <button
              onClick={() => window.history.back()}
              disabled={deleting}
              style={{
                background: 'none',
                border: '1px solid #D1D5DB',
                borderRadius: 8,
                padding: '12px 24px',
                fontSize: 16,
                cursor: deleting ? 'not-allowed' : 'pointer',
                marginTop: 12,
                width: '100%',
                color: '#6B7280',
                opacity: deleting ? 0.6 : 1,
              }}
            >
              Quay lại
            </button>
          </>
        ) : (
          <>
            <p style={{ color: '#6B7280', fontSize: 16, marginBottom: 24, lineHeight: 1.6 }}>
              Bạn chưa đăng nhập. Để xóa tài khoản, vui lòng gửi email tới:
            </p>

            <div style={{
              background: '#EFF6FF',
              border: '1px solid #BFDBFE',
              borderRadius: 8,
              padding: 16,
              marginBottom: 24,
              textAlign: 'center',
            }}>
              <strong style={{ color: '#1E40AF' }}>vananhaudio@gmail.com</strong>
              <p style={{ fontSize: 14, color: '#3730A3', margin: '8px 0 0 0' }}>
                Tiêu đề: "Delete my account"<br />
                Kèm email tài khoản của bạn
              </p>
            </div>

            <button
              onClick={() => window.location.href = '/'}
              style={{
                background: '#4F46E5',
                color: 'white',
                border: 'none',
                borderRadius: 8,
                padding: '12px 24px',
                fontSize: 16,
                fontWeight: 600,
                cursor: 'pointer',
                width: '100%',
              }}
            >
              Quay về trang chủ
            </button>
          </>
        )}
      </div>

      {showConfirm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 50 }}>
          <div style={{ width: '100%', maxWidth: 380, background: '#fff', borderRadius: 16, padding: 24, boxShadow: '0 20px 60px rgba(0,0,0,.28)', textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 20, color: '#111827' }}>Xác nhận xóa tài khoản?</h2>
            <p style={{ margin: '0 0 18px', fontSize: 15, color: '#6B7280', lineHeight: 1.6 }}>
              Tài khoản và dữ liệu cá nhân của bạn sẽ bị xóa vĩnh viễn. Hành động này không thể hoàn tác.
            </p>
            {error && <div style={{ marginBottom: 12, color: '#B91C1C', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: 10, fontSize: 13 }}>{error}</div>}
            <button
              onClick={handleDeleteAccount}
              disabled={deleting}
              style={{ width: '100%', background: '#DC2626', color: '#fff', border: 'none', borderRadius: 10, padding: '13px 16px', fontSize: 16, fontWeight: 700, cursor: deleting ? 'wait' : 'pointer', opacity: deleting ? .65 : 1 }}
            >
              {deleting ? 'Đang xóa tài khoản...' : 'Xóa tài khoản'}
            </button>
            <button
              onClick={() => { setShowConfirm(false); setError('') }}
              disabled={deleting}
              style={{ width: '100%', marginTop: 10, background: '#F9FAFB', color: '#374151', border: '1px solid #D1D5DB', borderRadius: 10, padding: '13px 16px', fontSize: 16, fontWeight: 600, cursor: deleting ? 'not-allowed' : 'pointer', opacity: deleting ? .6 : 1 }}
            >
              Hủy bỏ
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
