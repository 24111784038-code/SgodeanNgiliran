'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

type AuthTab = 'login' | 'register' | 'forgot'

export default function LoginPage() {
  const router = useRouter()
  const [tab, setTab] = useState<AuthTab>('login')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Login state
  const [identifier, setIdentifier] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  // Register state
  const [regName, setRegName] = useState('')
  const [regUsername, setRegUsername] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')

  // Forgot / Reset password state
  const [forgotEmail, setForgotEmail] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [hasRequestedReset, setHasRequestedReset] = useState(false)

  const switchTab = (nextTab: AuthTab) => {
    setTab(nextTab)
    setError('')
    setSuccess('')
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Segodean-POS',
        },
        body: JSON.stringify({ identifier, password: loginPassword }),
      })
      const data = (await res.json()) as { authenticated?: boolean; error?: string; user?: { role?: string } }
      if (!res.ok || !data.authenticated) {
        setError(data.error ?? 'Gagal masuk. Periksa kembali username dan password.')
        return
      }
      router.push(data.user?.role === 'kasir_out' ? '/kasir-out' : '/?page=cashier')
      router.refresh()
    } catch {
      setError('Terjadi kesalahan jaringan. Silakan coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Segodean-POS',
        },
        body: JSON.stringify({
          name: regName,
          username: regUsername,
          email: regEmail,
          password: regPassword,
        }),
      })
      const data = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Pendaftaran gagal.')
        return
      }
      setSuccess('Akun berhasil didaftarkan. Tunggu pengelola menetapkan role sebelum masuk.')
      setIdentifier(regUsername)
      setLoginPassword('')
      setTab('login')
    } catch {
      setError('Terjadi kesalahan jaringan. Silakan coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Segodean-POS',
        },
        body: JSON.stringify({ email: forgotEmail }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        message?: string
        demoResetToken?: string
        error?: string
      }
      if (!res.ok) {
        setError(data.error ?? 'Gagal memproses permintaan reset password.')
        return
      }
      setHasRequestedReset(true)
      if (data.demoResetToken) {
        setResetToken(data.demoResetToken)
        setSuccess(
          'Token reset password berhasil dibuat (otomatis terisi untuk mode demo). Silakan masukkan password baru.',
        )
      } else {
        setSuccess(data.message ?? 'Jika email terdaftar, token reset password telah dibuat.')
      }
    } catch {
      setError('Terjadi kesalahan jaringan. Silakan coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Segodean-POS',
        },
        body: JSON.stringify({ token: resetToken, password: newPassword }),
      })
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string }
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Gagal memperbarui password.')
        return
      }
      setSuccess(data.message ?? 'Password berhasil diperbarui. Silakan masuk.')
      setHasRequestedReset(false)
      setResetToken('')
      setNewPassword('')
      setTab('login')
    } catch {
      setError('Terjadi kesalahan jaringan. Silakan coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f6f0] px-4 py-12 text-[#303a32]">
      <div className="w-full max-w-md rounded-2xl border border-[#d9dfd4] bg-white p-8 shadow-sm">
        <div className="mb-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#4a6b53]">
            Sgodean Springs DSS
          </p>
          <h1 className="mt-2 text-2xl font-bold text-[#223026]">Portal Pengelola</h1>
          <p className="mt-1 text-sm text-[#5c6b60]">
            Masuk, daftar akun baru, atau atur ulang kata sandi pengelola.
          </p>
        </div>

        <div className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-[#eef1eb] p-1 text-sm font-medium">
          <button
            type="button"
            onClick={() => switchTab('login')}
            className={`rounded-lg py-2 transition ${
              tab === 'login' ? 'bg-white text-[#223026] shadow-xs' : 'text-[#5c6b60] hover:text-[#223026]'
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => switchTab('register')}
            className={`rounded-lg py-2 transition ${
              tab === 'register' ? 'bg-white text-[#223026] shadow-xs' : 'text-[#5c6b60] hover:text-[#223026]'
            }`}
          >
            Daftar
          </button>
          <button
            type="button"
            onClick={() => switchTab('forgot')}
            className={`rounded-lg py-2 transition ${
              tab === 'forgot' ? 'bg-white text-[#223026] shadow-xs' : 'text-[#5c6b60] hover:text-[#223026]'
            }`}
          >
            Lupa Sandi
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {success}
          </div>
        )}

        {tab === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5c6b60]">
                Username atau Email
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="contoh: pengelola1"
                className="w-full rounded-xl border border-[#cfd7cc] bg-[#fcfcfa] px-4 py-2.5 text-sm outline-none focus:border-[#4a6b53]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5c6b60]">
                Password
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full rounded-xl border border-[#cfd7cc] bg-[#fcfcfa] px-4 py-2.5 text-sm outline-none focus:border-[#4a6b53]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#4a6b53] py-2.5 text-sm font-semibold text-white transition hover:bg-[#3d5a45] disabled:opacity-60"
            >
              {loading ? 'Memproses...' : 'Masuk ke Dashboard'}
            </button>
          </form>
        )}

        {tab === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5c6b60]">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Nama lengkap Anda"
                className="w-full rounded-xl border border-[#cfd7cc] bg-[#fcfcfa] px-4 py-2.5 text-sm outline-none focus:border-[#4a6b53]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5c6b60]">
                Username
              </label>
              <input
                type="text"
                required
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value)}
                placeholder="contoh: kasir_sgodean"
                className="w-full rounded-xl border border-[#cfd7cc] bg-[#fcfcfa] px-4 py-2.5 text-sm outline-none focus:border-[#4a6b53]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5c6b60]">
                Email
              </label>
              <input
                type="email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="email@contoh.com"
                className="w-full rounded-xl border border-[#cfd7cc] bg-[#fcfcfa] px-4 py-2.5 text-sm outline-none focus:border-[#4a6b53]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5c6b60]">
                Password (min. 6 karakter)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="Buat password"
                className="w-full rounded-xl border border-[#cfd7cc] bg-[#fcfcfa] px-4 py-2.5 text-sm outline-none focus:border-[#4a6b53]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#4a6b53] py-2.5 text-sm font-semibold text-white transition hover:bg-[#3d5a45] disabled:opacity-60"
            >
              {loading ? 'Mendaftarkan...' : 'Daftar Akun'}
            </button>
          </form>
        )}

        {tab === 'forgot' && (
          <div className="space-y-4">
            {!hasRequestedReset ? (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5c6b60]">
                    Email Terdaftar
                  </label>
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="email@contoh.com"
                    className="w-full rounded-xl border border-[#cfd7cc] bg-[#fcfcfa] px-4 py-2.5 text-sm outline-none focus:border-[#4a6b53]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-[#4a6b53] py-2.5 text-sm font-semibold text-white transition hover:bg-[#3d5a45] disabled:opacity-60"
                >
                  {loading ? 'Memproses...' : 'Minta Token Reset Password'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5c6b60]">
                    Token Reset
                  </label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Tempel token reset"
                    className="w-full rounded-xl border border-[#cfd7cc] bg-[#fcfcfa] px-4 py-2.5 text-sm outline-none focus:border-[#4a6b53]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5c6b60]">
                    Password Baru (min. 6 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Masukkan password baru"
                    className="w-full rounded-xl border border-[#cfd7cc] bg-[#fcfcfa] px-4 py-2.5 text-sm outline-none focus:border-[#4a6b53]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-[#4a6b53] py-2.5 text-sm font-semibold text-white transition hover:bg-[#3d5a45] disabled:opacity-60"
                >
                  {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
                </button>
              </form>
            )}
          </div>
        )}

        <div className="mt-6 border-t border-[#eef1eb] pt-4 text-center">
          <Link href="/" className="text-xs font-medium text-[#4a6b53] hover:underline">
            &larr; Kembali ke Beranda Sgodean
          </Link>
        </div>
      </div>
    </main>
  )
}
