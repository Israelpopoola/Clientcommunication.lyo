import SignupForm from '@/components/SignupForm';

export default function SignupPage() {
  return (
    <div style={{
      minHeight: '100vh', background: 'var(--bg)',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', sans-serif", padding: '40px 24px',
    }}>
      <div style={{
        fontFamily: "'Newsreader', serif", fontStyle: 'italic',
        fontSize: 22, color: 'var(--text)', letterSpacing: '-0.01em', marginBottom: 48,
      }}>
        Ly&#333; CC
      </div>
      <SignupForm />
    </div>
  );
}
