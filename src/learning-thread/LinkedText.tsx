// Chữ trong lượt trao đổi, link https bấm mở được (vd học viên dán link ảnh bản phôi trên Drive / Photos / iCloud).
// Chỉ dựng thẻ <a> cho chuỗi bắt đầu bằng https:// ; phần còn lại giữ nguyên là chữ (React tự thoát ký tự, không chèn HTML).
const LINK = /(https:\/\/[^\s<>"'`]+)/g
const TRAILING = /[.,;:!?)\]}…]+$/

export default function LinkedText({ text }: { text: string }) {
  return (
    <>
      {text.split(LINK).map((part, i) => {
        if (i % 2 === 0) return part
        const tail = TRAILING.exec(part)?.[0] ?? ''
        const url = tail ? part.slice(0, -tail.length) : part
        return (
          <span key={i}>
            <a href={url} target="_blank" rel="noopener noreferrer nofollow ugc" style={{ textDecoration: 'underline', overflowWrap: 'anywhere' }}>{url}</a>{tail}
          </span>
        )
      })}
    </>
  )
}
