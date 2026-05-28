// Candidate exam page — proctoring + questions
// TODO: implement full exam UI
export default function ExamPage({ params }: { params: { token: string } }) {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-gray-500">Loading exam for token: {params.token}</p>
    </div>
  )
}
