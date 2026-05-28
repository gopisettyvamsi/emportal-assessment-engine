// Results page after submission
// TODO: implement results UI
export default function ResultsPage({ params }: { params: { token: string } }) {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center space-y-2">
        <h2 className="text-xl font-semibold text-gray-800">Assessment Submitted</h2>
        <p className="text-gray-500 text-sm">Thank you. Your results will be shared shortly.</p>
      </div>
    </div>
  )
}
