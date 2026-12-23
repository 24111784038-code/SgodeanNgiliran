'use client'

import Image from 'next/image'
import SpotlightSection from '@/components/SpotlightSection'
import { useEffect, useMemo, useState } from 'react'
import { useLocalEntry } from '@/lib/use-local-entry'
import { syncCapacityQueue, syncQueueMessage } from '@/lib/capacity-sync-client'
import { getSgodeanTariff, getTariffDateKey, REGULAR_PRICE, HOLIDAY_PRICE } from '@/lib/ticket-tariff'

// Kontak publik resmi Sgodean. Tidak terkait kredensial autentikasi/Google Sheets.
const sgodeanContact = {
  admin: 'Wisata Sgodean',
  phone: '0857-4340-8556',
  whatsapp: 'https://wa.me/6285743408556',
  email: 'sgodeanngiliran@gmail.com',
  instagram: 'https://www.instagram.com/wisata_sgodean/',
  facebook: 'https://www.facebook.com/search/pages/?q=Sgodean%20Park%20Ngiliran',
  maps: 'https://maps.app.goo.gl/YUWwbxduwQtwo7jW7?g_st=ac',
  hours: '08.00–17.00 WIB',
} as const

function whatsappMessage(message: string) {
  return sgodeanContact.whatsapp + '?text=' + encodeURIComponent(message)
}

function ContactLinks({ dark = false }: { dark?: boolean }) {
  const links = [
    { label: 'WhatsApp', detail: sgodeanContact.phone, href: sgodeanContact.whatsapp },
    { label: 'Email', detail: sgodeanContact.email, href: 'mailto:' + sgodeanContact.email },
    { label: 'Instagram', detail: '@wisata_sgodean', href: sgodeanContact.instagram },
    { label: 'Facebook (cari halaman)', detail: 'Sgodean Park Ngiliran', href: sgodeanContact.facebook },
    { label: 'Google Maps', detail: 'Lokasi wisata Sgodean', href: sgodeanContact.maps },
  ]
  return (
    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {links.map(link => (
        <a key={link.label} href={link.href} target={link.href.startsWith('mailto:') ? undefined : '_blank'} rel="noopener noreferrer"
          className={`group min-w-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 ${dark ? 'text-white/80 hover:text-white' : 'text-[#526b56] hover:text-[#303a32]'}`}>
          <span className="block text-[10px] font-bold uppercase tracking-wider">{link.label}</span>
          <span className="mt-1 flex items-start gap-2 text-sm font-semibold">
            <span className="min-w-0 break-words">{link.detail}</span>
            <Icon name="arrow" size={14} className="mt-0.5 shrink-0 transition group-hover:translate-x-0.5" />
          </span>
        </a>
      ))}
    </div>
  )
}

type Page =
  | 'home'
  | 'map'
  | 'portal'
  | 'spotlight'
  | 'gallery'
  | 'capacity'
  | 'facilities'
  | 'pricing'
  | 'cashier'
  | 'service'

type CashierTransaction = {
  id: string
  timestamp: string
  ticketId: string
  category: string
  unitPrice: number
  quantity: number
  payment: 'Tunai' | 'QRIS'
  total: number
  syncStatus: 'Synced' | 'Pending' | 'Failed'
  syncError?: string
  localManaged?: true
  status: 'Valid' | 'Canceled'
}

type IconName =
  | 'leaf'
  | 'menu'
  | 'close'
  | 'users'
  | 'clock'
  | 'droplet'
  | 'arrow'
  | 'map'
  | 'ticket'
  | 'camera'
  | 'message'
  | 'star'
  | 'shield'
  | 'calendar'
  | 'route'
  | 'chart'
  | 'lock'
  | 'cloud'
  | 'plus'
  | 'minus'
  | 'chevron'

function Icon({
  name,
  size = 20,
  className = '',
}: {
  name: IconName
  size?: number
  className?: string
}) {
  const paths: Record<IconName, React.ReactNode> = {
    leaf: (
      <>
        <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 18 2 18 2c1 5.7-1.1 10.6-5.7 12.4" />
        <path d="M2 21c0-3 1.85-5.36 5.08-6.94C9.5 12.88 12 11 13 8" />
      </>
    ),
    menu: (
      <>
        <path d="M4 7h16M4 12h16M4 17h16" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    droplet: <path d="M12 2.7 6.4 9a7.2 7.2 0 1 0 11.2 0L12 2.7Z" />,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    map: (
      <>
        <path d="m3 6 5-3 8 3 5-3v15l-5 3-8-3-5 3V6Z" />
        <path d="M8 3v15M16 6v15" />
      </>
    ),
    ticket: (
      <>
        <path d="M2 9a3 3 0 0 0 0 6v3h20v-3a3 3 0 0 0 0-6V6H2v3Z" />
        <path d="M13 6v2m0 3v2m0 3v2" />
      </>
    ),
    camera: (
      <>
        <path d="M14.5 4 16 7h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h4l1.5-3h5Z" />
        <circle cx="12" cy="13" r="3.5" />
      </>
    ),
    message: (
      <>
        <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v8Z" />
        <path d="M8 9h8M8 13h5" />
      </>
    ),
    star: <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2 2 9.3l6.9-1L12 2Z" />,
    shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />,
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),
    route: (
      <>
        <circle cx="6" cy="19" r="3" />
        <path d="M9 19h3.5a4.5 4.5 0 0 0 0-9h-1a4.5 4.5 0 0 1 0-9H15" />
        <circle cx="18" cy="3" r="3" />
      </>
    ),
    chart: <path d="M4 20V10m6 10V4m6 16v-7m5 7H2" />,
    lock: (
      <>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </>
    ),
    cloud: <path d="M17.5 19H7a5 5 0 1 1 1.7-9.7A6 6 0 0 1 20 12a3.5 3.5 0 0 1-2.5 7Z" />,
    plus: <path d="M12 5v14M5 12h14" />,
    minus: <path d="M5 12h14" />,
    chevron: <path d="m9 18 6-6-6-6" />,
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

type MemoryGalleryItem = { id: string; name: string; city: string; rating: number; photos: number; image: string; quote: string }
type MemoryGalleryData = { items: MemoryGalleryItem[]; count: number; average: number | null }
const emptyMemoryGallery: MemoryGalleryData = { items: [], count: 0, average: null }

// Galeri awal dipertahankan terpisah dari unggahan yang telah dimoderasi.
const originalGallery: MemoryGalleryItem[] = [
  {
    id: 'original-1',
    name: 'Ayu',
    city: 'Madiun',
    rating: 5,
    photos: 1,
    image: '/assets/segodean-real/pool-sign.jpg',
    quote: 'Airnya benar-benar jernih dan segar.',
  },
  {
    id: 'original-2',
    name: 'Raka',
    city: 'Surabaya',
    rating: 5,
    photos: 1,
    image: '/assets/segodean-real/spring-tree.jpg',
    quote: 'Tempat terbaik untuk rehat bersama keluarga.',
  },
  {
    id: 'original-3',
    name: 'Nadia',
    city: 'Magetan',
    rating: 5,
    photos: 1,
    image: '/assets/segodean-real/signature-drinks.jpg',
    quote: 'Teduh, bersih, dan pelayanannya ramah.',
  },
  {
    id: 'original-4',
    name: 'Bagas',
    city: 'Ngawi',
    rating: 4,
    photos: 1,
    image: '/assets/segodean-real/dining-area.jpg',
    quote: 'Suasana pagi di sini sangat menenangkan.',
  },
  {
    id: 'original-5',
    name: 'Intan',
    city: 'Ponorogo',
    rating: 5,
    photos: 1,
    image: '/assets/segodean-real/entrance.jpg',
    quote: 'Pasti kembali lagi saat libur berikutnya.',
  },
]

const portalItems: {
  page: Page
  icon: IconName
  title: string
  label: string
  copy: string
  image: string
  accent: string
}[] = [
  {
    page: 'capacity',
    icon: 'chart',
    title: 'Cek Kapasitas Live',
    label: 'Live real-time',
    copy: 'Sisa kuota dan prediksi jam sepi kunjungan.',
    image: '/assets/segodean-real/main-pool.jpg',
    accent: '#49a66a',
  },
  {
    page: 'facilities',
    icon: 'map',
    title: 'Peta Fasilitas GIS',
    label: 'Peta zona',
    copy: 'Kolam dewasa, anak, gazebo, dan kepadatan zona.',
    image: '/assets/segodean-real/spring-tree.jpg',
    accent: '#3b9db7',
  },
  {
    page: 'pricing',
    icon: 'ticket',
    title: 'Tarif & Testimoni',
    label: 'Info & ulasan',
    copy: 'Rincian tiket masuk dan cerita wisatawan.',
    image: '/assets/segodean-real/ticket-board.jpg',
    accent: '#d97706',
  },
  {
    page: 'cashier',
    icon: 'shield',
    title: 'Portal Kasir & DSS',
    label: 'Akses pengelola',
    copy: 'Arus pengunjung dan kontrol operasional.',
    image: '/assets/segodean-real/ticket-window.jpg',
    accent: '#b7c4a8',
  },
  {
    page: 'service',
    icon: 'message',
    title: 'Customer Service',
    label: 'Pusat bantuan',
    copy: 'FAQ, live chat, dan reservasi rombongan.',
    image: '/assets/segodean-real/dining-area.jpg',
    accent: '#49a66a',
  },
]

function App() {
  const [page, setPage] = useState<Page>('home')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isOutCashier, setIsOutCashier] = useState(false)
  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const [roleModal, setRoleModal] = useState(false)
  const [pin, setPin] = useState('')
  const [pinError, setPinError] = useState('')
  const [visitors, setVisitors] = useState<number | null>(null)
  const [now, setNow] = useState<Date | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [faq, setFaq] = useState<number | null>(0)
  const [galleryFilter, setGalleryFilter] = useState(0)
  const [memoryGallery, setMemoryGallery] = useState<MemoryGalleryData>(emptyMemoryGallery)
  const [galleryStatus, setGalleryStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('page') === 'gallery') setPage('gallery')
  }, [])
  useEffect(() => {
    if (page !== 'home' && page !== 'gallery') return
    let stopped = false
    let sequence = 0
    async function refreshGallery() {
      const id = ++sequence
      try {
        const response = await fetch('/api/kenangan', { cache: 'no-store' })
        if (!response.ok) throw new Error('Galeri tidak tersedia')
        const data = (await response.json()) as MemoryGalleryData
        if (!stopped && id === sequence) { setMemoryGallery(data); setGalleryStatus('ready') }
      } catch {
        if (!stopped && id === sequence) { setMemoryGallery(emptyMemoryGallery); setGalleryStatus('error') }
      }
    }
    void refreshGallery()
    const interval = window.setInterval(() => void refreshGallery(), 30000)
    window.addEventListener('focus', refreshGallery)
    return () => { stopped = true; window.clearInterval(interval); window.removeEventListener('focus', refreshGallery) }
  }, [page])
  const [selectedDay, setSelectedDay] = useState('Sab')
  const [mapMode, setMapMode] = useState<'satellite' | 'terrain'>('satellite')
  const [mapScale, setMapScale] = useState(1)
  const [toast, setToast] = useState('')

  useEffect(() => {
    setNow(new Date())
    const clock = window.setInterval(() => setNow(new Date()), 1000)
    return () => {
      window.clearInterval(clock)
    }
  }, [])

  useEffect(() => {
    let stopped = false
    let seq = 0
    async function refreshCapacity() {
      const requestId = ++seq
      try {
        const response = await fetch('/api/capacity', { cache: 'no-store' })
        const data = (await response.json()) as { localConnected?: boolean; snapshot?: { inside: number } | null }
        const inside = data.snapshot?.inside
        if (!stopped && requestId === seq) {
          setVisitors(response.ok && data.localConnected && typeof inside === 'number' && Number.isInteger(inside) && inside >= 0 && inside <= 800 ? inside : null)
        }
      } catch {
        if (!stopped && requestId === seq) setVisitors(null)
      }
    }
    void refreshCapacity()
    const timer = window.setInterval(() => void refreshCapacity(), 5000)
    return () => { stopped = true; window.clearInterval(timer) }
  }, [])

  useEffect(() => {
    const restoreSession = async () => {
      try {
        const response = await fetch('/api/auth/session', {
          credentials: 'same-origin',
        })
        if (!response.ok) return
        const result = (await response.json()) as { authenticated?: boolean; role?: string }
        const authenticated = result.authenticated === true
        const outSession = authenticated && result.role === 'kasir_out'
        setIsOutCashier(outSession)
        setIsAdmin(authenticated && !outSession)
        if (outSession) {
          if (new URLSearchParams(window.location.search).get('page') === 'cashier') {
            window.location.replace('/kasir-out')
          }
          return
        }
        if (authenticated && new URLSearchParams(window.location.search).get('page') === 'cashier') {
          setPage('cashier')
        }
      } catch {
        // Biarkan tetap sebagai pengunjung jika pemeriksaan sesi gagal
      }
    }
    void restoreSession()
  }, [])

  const date = now
    ? new Intl.DateTimeFormat('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(now)
    : 'Memuat tanggal'
  const time = now
    ? new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZone: 'Asia/Jakarta',
      }).format(now)
    : '--.--.--'

  const go = (target: Page) => {
    if (target === 'cashier' && isOutCashier) {
      window.location.href = '/kasir-out'
      return
    }
    if (target === 'cashier' && !isAdmin) {
      window.location.href = '/login'
      return
    }
    setPage(target)
    setMobileOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const notify = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 3000)
  }

  const login = async () => {
    if (isLoggingIn) return
    if (!pin.trim()) {
      setPinError('Masukkan PIN atau password pengelola.')
      return
    }

    setIsLoggingIn(true)
    setPinError('')
    try {
      const response = await fetch('/api/auth/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Segodean-POS',
        },
        body: JSON.stringify({ password: pin }),
      })
      const result = (await response.json()) as { authenticated?: boolean; error?: string }
      if (response.ok && result.authenticated === true) {
        setIsAdmin(true)
        setRoleModal(false)
        setPin('')
        setPinError('')
        notify('Mode Pengelola aktif.')
      } else {
        setPinError(result.error ?? 'PIN/Password tidak sesuai.')
      }
    } catch {
      setPinError('Tidak dapat terhubung ke server autentikasi.')
    } finally {
      setIsLoggingIn(false)
    }
  }

  const logout = async () => {
    try {
      await fetch('/api/auth/session', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: {
          'X-Requested-With': 'Segodean-POS',
        },
      })
    } catch {
      // Tetap akhiri status lokal jika server tidak terjangkau
    } finally {
      setIsAdmin(false)
      setPage('home')
      notify('Sesi Pengelola diakhiri.')
    }
  }

  const filteredGallery = useMemo(
    () => (galleryFilter ? memoryGallery.items.filter((item) => item.rating === galleryFilter) : memoryGallery.items),
    [galleryFilter, memoryGallery.items],
  )

  return (
    <div className="min-h-screen bg-[#f7f6f0] text-[#303a32]">
      {page !== 'cashier' && (
        <GlobalNavigation
          page={page}
          visitors={visitors}
          date={date}
          time={time}
          isAdmin={isAdmin}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
          go={go}
          toggleRole={() => {
            if (isOutCashier) {
              window.location.href = '/kasir-out'
            } else if (isAdmin) {
              void logout()
            } else {
              window.location.href = '/login'
            }
          }}
        />
      )}

      <main>
        {page === 'home' && (
          <HomePage visitors={visitors} date={date} time={time} go={go} notify={notify} memories={memoryGallery.items} galleryStatus={galleryStatus} />
        )}
        {page === 'map' && (
          <MapPage
            go={go}
            visitors={visitors}
            mapMode={mapMode}
            setMapMode={setMapMode}
            scale={mapScale}
            setScale={setMapScale}
          />
        )}
        {page === 'portal' && <PortalPage go={go} />}
        {page === 'spotlight' && <SpotlightSection standalone />}
        {page === 'gallery' && (
          <GalleryPage
            items={filteredGallery}
            stats={memoryGallery}
            galleryStatus={galleryStatus}
            filter={galleryFilter}
            setFilter={setGalleryFilter}
            go={go}
          />
        )}
        {page === 'capacity' && (
          <CapacityPage visitors={visitors} day={selectedDay} setDay={setSelectedDay} go={go} />
        )}
        {page === 'facilities' && <FacilitiesPage go={go} />}
        {page === 'pricing' && <PricingPage go={go} notify={notify} />}
        {page === 'cashier' && isAdmin && (
          <CashierPage
            go={go}
            isAdmin={isAdmin}
            visitors={visitors}
            setVisitors={setVisitors}
            requestAdmin={() => {
              window.location.href = '/login'
            }}
            onLogout={() => void logout()}
            onSessionExpired={() => {
              setIsAdmin(false)
              window.location.href = '/login'
            }}
            notify={notify}
          />
        )}
        {page === 'service' && <ServicePage go={go} faq={faq} setFaq={setFaq} />}
      </main>

      {page !== 'cashier' && (
        <footer className="border-t border-white/10 bg-[#3f5143] px-5 py-8 text-xs text-white/50 md:px-8 lg:px-14">
          <div className="mx-auto flex max-w-[1320px] flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <Icon name="leaf" size={17} className="text-[#b7c4a8]" />
              <span>© 2026 Sgodean Springs • Panekan, Magetan</span>
            </div>
            <div className="flex gap-5">
              <button onClick={() => go('home')} className="hover:text-white">
                Beranda
              </button>
              <button onClick={() => go('portal')} className="hover:text-white">
                Layanan
              </button>
              <button onClick={() => go('service')} className="hover:text-white">
                Bantuan
              </button>
            </div>
          </div>
          <div className="mx-auto mt-7 grid max-w-[1320px] gap-7 border-t border-white/15 pt-7 md:grid-cols-[.7fr_1.3fr]">
            <div>
              <h2 className="font-display text-lg font-bold text-white">Hubungi {sgodeanContact.admin}</h2>
              <p className="mt-2 flex items-center gap-2 text-white/80"><Icon name="clock" size={15} /> Jam pelayanan admin: {sgodeanContact.hours}</p>
            </div>
            <ContactLinks dark />
          </div>
        </footer>
      )}

      {page !== 'cashier' && (
        <button
          onClick={() => setChatOpen(!chatOpen)}
          className="btn-3d-emerald fixed bottom-6 right-6 z-40 grid h-14 w-14 place-items-center rounded-full text-white"
          aria-label={chatOpen ? "Tutup bantuan WhatsApp" : "Hubungi admin melalui WhatsApp"}
        >
          <Icon name={chatOpen ? 'close' : 'message'} size={21} />
        </button>
      )}

      {page !== 'cashier' && chatOpen && (
        <div className="card-3d fixed bottom-24 right-5 z-40 w-[calc(100vw-40px)] max-w-[350px] overflow-hidden rounded-2xl">
          <div className="bg-[#526b56] p-4 text-white">
            <p className="font-display text-sm font-bold">{sgodeanContact.admin}</p>
            <p className="mt-1 text-[10px] text-[#b7c4a8]">Pelayanan admin • {sgodeanContact.hours}</p>
          </div>
          <div className="p-4">
            <div className="rounded-xl rounded-tl-none bg-[#e9e5d8] p-3 text-xs leading-5">
              Halo! Ada yang bisa kami bantu terkait kuota, tiket, atau reservasi?
            </div>
            <form className="mt-3 flex gap-2" onSubmit={event => {
              event.preventDefault()
              const message = String(new FormData(event.currentTarget).get('message') || '').trim()
              if (!message) return
              window.location.assign(whatsappMessage(message))
            }}>
              <input name="message" required maxLength={1000} aria-label="Pesan untuk admin"
                className="input-3d min-w-0 flex-1 rounded-lg px-3 py-2.5 text-xs"
                placeholder="Ketik pesan..."
              />
              <button type="submit"
                className="btn-3d-emerald rounded-lg px-4 text-xs font-bold text-white"
              >
                WhatsApp
              </button>
            </form>
            <p className="mt-3 text-[10px] leading-5 text-[#526b56]">Pesan dibuka di WhatsApp; tekan Kirim di sana untuk menghubungi admin.</p>
          </div>
        </div>
      )}

      {roleModal && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-[#3f5143]/80 p-4 backdrop-blur-sm sm:p-5">
          <div className="card-3d max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl p-6 sm:p-7">
            <div className="flex items-start justify-between">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-[#e9e5d8] text-[#526b56]">
                <Icon name="shield" size={22} />
              </span>
              <button onClick={() => setRoleModal(false)} className="text-[#303a32]">
                <Icon name="close" />
              </button>
            </div>
            <h2 className="mt-6 font-display text-2xl font-bold">Masuk sebagai Pengelola</h2>
            <p className="mt-2 text-sm leading-6 text-[#303a32]">
              Masukkan PIN atau password pengelola untuk mengaktifkan kontrol operasional DSS.
            </p>
            <label className="mt-6 block text-[11px] font-bold uppercase tracking-wider text-[#303a32]">
              PIN / Password Pengelola
            </label>
            <input
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && void login()}
              type="password"
              maxLength={128}
              autoComplete="current-password"
              className="input-3d mt-2 w-full rounded-xl px-4 py-3.5 font-display text-lg tracking-[0.25em]"
              placeholder="••••••••"
              autoFocus
            />
            {pinError && <p className="mt-2 text-xs font-semibold text-red-700">{pinError}</p>}
            <button
              onClick={() => void login()}
              disabled={isLoggingIn}
              className="btn-3d-emerald mt-5 w-full rounded-xl px-5 py-3.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {isLoggingIn ? 'Memverifikasi...' : 'Aktifkan Mode Pengelola'}
            </button>
            <p className="mt-4 text-center text-[10px] text-[#526b56]">
              Autentikasi diverifikasi melalui sesi server terenkripsi.
            </p>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-7 left-1/2 z-[80] -translate-x-1/2 rounded-full bg-[#526b56] px-5 py-3 text-center text-xs font-bold text-white shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  )
}

function GlobalNavigation({
  page,
  visitors,
  date,
  time,
  isAdmin,
  mobileOpen,
  setMobileOpen,
  go,
  toggleRole,
}: {
  page: Page
  visitors: number | null
  date: string
  time: string
  isAdmin: boolean
  mobileOpen: boolean
  setMobileOpen: React.Dispatch<React.SetStateAction<boolean>>
  go: (page: Page) => void
  toggleRole: () => void
}) {
  const publicLinks: [Page, string][] = [
    ['home', 'Beranda'],
    ['portal', 'Pesona Sgodean'],
    ['capacity', 'Informasi Kolam'],
    ['pricing', 'Harga Tiket'],
    ['spotlight', 'Jelajahi Ngiliran'],
    ['gallery', 'Ulasan Pengunjung'],
    ['map', 'Informasi Lokasi'],
  ]

  return (
    <header className="sticky top-0 z-50 shadow-[0_2px_12px_rgba(11,36,27,.12)]">
      <div className="bg-[#3f5143] px-4 text-white sm:px-6 lg:px-10">
        <div className="mx-auto flex h-12 max-w-[1500px] items-center justify-between gap-4">
          <button onClick={() => go('home')} className="flex shrink-0 items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#526b56] text-[#71c78c]">
              <Icon name="chart" size={16} />
            </span>
            <span className="hidden text-left sm:block">
              <span className="block font-display text-[11px] font-bold">SGODEAN NGILIRAN DSS.</span>
              <span className="mt-0.5 flex items-center gap-1 text-[8px] text-[#b7c4a8]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#b7c4a8]" /> Sistem Terhubung
              </span>
            </span>
          </button>

          <nav className="hidden h-full items-center gap-1 lg:flex">
            {[
              ['home', 'leaf', 'Halaman Publik'],
              ...(isAdmin ? [['cashier', 'ticket', 'Dashboard Kasir POS']] : []),
              ['capacity', 'chart', 'Laporan & Kapasitas'],
              ['service', 'shield', 'Layanan & Bantuan'],
            ].map(([target, icon, label]) => (
              <button
                key={target}
                onClick={() => go(target as Page)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-[9px] font-bold transition ${
                  (target === 'home' &&
                    (['home', 'map', 'portal', 'gallery', 'pricing', 'spotlight'] as Page[]).includes(page)) ||
                  page === target
                    ? 'bg-[#526b56] text-white'
                    : 'text-white/55 hover:bg-white/7 hover:text-white'
                }`}
              >
                <Icon name={icon as IconName} size={13} />
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 text-[8px] text-white/45 xl:flex">
              <Icon name="calendar" size={12} />
              {date} • {time} WIB
            </span>
            <button
              onClick={toggleRole}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[9px] font-bold ${
                isAdmin
                  ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                  : 'border-white/15 bg-white/6 text-white/70'
              }`}
            >
              <Icon name={isAdmin ? 'shield' : 'users'} size={12} />
              {isAdmin ? 'Pengelola' : 'Pengunjung'}
            </button>
          </div>
        </div>
      </div>

      <div className="border-b border-[#e9e5d8] bg-white px-4 sm:px-6 lg:px-10">
        <div className="mx-auto flex h-[68px] max-w-[1500px] items-center justify-between gap-5">
          <button onClick={() => go('home')} className="flex shrink-0 items-center gap-3 text-left">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#526b56] text-[#b7c4a8] shadow-sm">
              <Icon name="droplet" size={19} />
            </span>
            <span>
              <span className="block font-display text-sm font-extrabold leading-none">
                SGODEAN
              </span>
              <span className="mt-1.5 block text-[8px] font-medium text-[#526b56]">
                Wisata Sumber Air • Magetan
              </span>
            </span>
          </button>

          <nav className="hidden items-center gap-3 xl:flex 2xl:gap-6">
            {publicLinks.map(([target, label]) => (
              <button
                key={target}
                onClick={() => go(target)}
                className={`public-nav-link ${page === target ? 'active' : ''}`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={() => go('capacity')}
              className="btn-3d-emerald hidden items-center gap-2 rounded-xl px-4 py-2.5 text-[10px] font-bold text-white sm:flex"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b7c4a8]" />
              Cek Ketersediaan • {visitors === null ? 'Belum tersedia' : `${800 - visitors} Sisa`}
            </button>
            <button
              onClick={() => setMobileOpen((value) => !value)}
              className="grid h-10 w-10 place-items-center rounded-xl border border-[#e9e5d8] text-[#526b56] xl:hidden"
              aria-label="Buka menu navigasi"
            >
              <Icon name={mobileOpen ? 'close' : 'menu'} size={19} />
            </button>
          </div>
        </div>
      </div>

      {mobileOpen && (
        <div className="absolute inset-x-0 max-h-[calc(100dvh-116px)] overflow-y-auto border-b border-[#e9e5d8] bg-white px-5 py-4 shadow-2xl xl:hidden">
          <div className="mb-2 flex items-center justify-between rounded-xl bg-[#f7f6f0] px-3 py-2 text-[10px] font-semibold text-[#526b56]">
            <span className="flex items-center gap-1.5">
              <Icon name="calendar" size={12} />
              {date} • {time} WIB
            </span>
          </div>
          {publicLinks.map(([target, label]) => (
            <button
              key={target}
              onClick={() => go(target)}
              className={`flex w-full items-center justify-between border-b border-[#e9e5d8] py-3 text-left text-xs font-bold ${
                page === target ? 'text-[#526b56]' : 'text-[#303a32]'
              }`}
            >
              {label}
              <Icon name="chevron" size={14} className="text-[#526b56]" />
            </button>
          ))}
          <button
            onClick={() => go('service')}
            className={`flex w-full items-center justify-between border-b border-[#e9e5d8] py-3 text-left text-xs font-bold ${
              page === 'service' ? 'text-[#526b56]' : 'text-[#303a32]'
            }`}
          >
            Layanan & Bantuan
            <Icon name="chevron" size={14} className="text-[#526b56]" />
          </button>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              onClick={() => go('capacity')}
              className="btn-3d-light flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold text-[#526b56] sm:hidden"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#526b56]" />
              Cek Ketersediaan • {visitors === null ? 'Belum tersedia' : `${800 - visitors} Sisa`}
            </button>
            {isAdmin && (
              <button
                onClick={() => go('cashier')}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#526b56] px-4 py-3 text-xs font-bold text-white sm:col-span-2"
              >
                <Icon name="ticket" size={15} />
                Buka Dashboard Kasir POS
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  )
}

function HomePage({
  visitors,
  date,
  time,
  go,
  notify,
  memories,
  galleryStatus,
}: {
  memories: MemoryGalleryItem[]
  galleryStatus: 'loading' | 'ready' | 'error'
  visitors: number | null
  date: string
  time: string
  go: (page: Page) => void
  notify: (message: string) => void
}) {
  return (
    <>
      <section className="relative min-h-[calc(100svh-116px)] overflow-hidden bg-[#526b56]">
        <Image
          src="/assets/segodean-real/main-pool.jpg"
          alt="Mata air Sgodean di tengah rimbun hutan Lawu"
          fill
          priority
          unoptimized
          sizes="100vw"
          className="scale-[1.03] object-cover"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,24,17,.9)_0%,rgba(6,27,19,.52)_48%,rgba(6,27,19,.08)_78%),linear-gradient(0deg,rgba(5,24,17,.78)_0%,transparent_50%)]" />
        <div className="relative z-10 mx-auto flex min-h-[calc(100svh-116px)] max-w-[1500px] flex-col justify-between px-5 py-8 sm:px-8 lg:px-14 lg:py-12">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#e9e5d8]">
              <Icon name="leaf" size={14} />
              Sgodean Ngiliran • Panekan, Magetan
            </span>
            <span className="hidden items-center gap-2 rounded-full border border-white/20 bg-black/15 px-4 py-2 text-[10px] font-semibold text-white/70 backdrop-blur-md sm:flex">
              <Icon name="calendar" size={13} />
              {date} • {time} WIB
            </span>
          </div>

          <div className="grid items-end gap-10 pb-3 lg:grid-cols-[1fr_330px]">
            <div className="max-w-4xl">
              <p className="mb-5 text-xs font-bold uppercase tracking-[0.2em] text-[#b7c4a8]">
                Kembali dekat dengan alam
              </p>
              <h1 className="font-display text-[34px] font-semibold leading-[1.02] tracking-[-0.045em] text-white min-[390px]:text-[44px] sm:text-[68px] lg:text-[88px]">
                Jernih airnya.
                <br />
                <span className="text-[#b7c4a8]">Teduh suasananya.</span>
              </h1>
              <p className="mt-7 max-w-xl text-sm leading-7 text-white/68 sm:text-base">
                Sgodean Springs menghadirkan kesegaran mata air Lawu, ruang hijau yang tenang, dan
                pengalaman sederhana untuk dinikmati bersama keluarga.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <button
                  onClick={() => go('portal')}
                  className="group flex items-center gap-4 rounded-full bg-[#b7c4a8] py-2 pl-6 pr-2 text-xs font-bold text-[#526b56]"
                >
                  Jelajahi Sgodean
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-[#526b56] text-white transition group-hover:translate-x-1">
                    <Icon name="arrow" size={15} />
                  </span>
                </button>
                <button
                  onClick={() => go('map')}
                  className="flex items-center gap-2 rounded-full border border-white/25 bg-white/8 px-6 py-3 text-xs font-bold text-white backdrop-blur-md"
                >
                  <Icon name="route" size={16} /> Lihat Lokasi
                </button>
              </div>
            </div>

            <button
              onClick={() => go('capacity')}
              className="rounded-2xl border border-white/18 bg-[#526b56]/76 p-6 text-left text-white shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-[0.17em] text-white/45">
                  Kapasitas aktual
                </span>
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#b7c4a8]" />
              </div>
              <p className="mt-5 font-display text-4xl font-bold">
                {visitors ?? '—'}
                <span className="text-lg text-white/35"> / 800</span>
              </p>
              <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#b7c4a8]"
                  style={{ width: `${((visitors ?? 0) / 800) * 100}%` }}
                />
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-[10px]">
                <span className="font-bold text-[#b7c4a8]">{visitors === null ? 'Data belum tersedia' : visitors >= 800 ? 'Kapasitas penuh' : 'Masih tersedia'}</span>
                <Icon name="arrow" size={14} />
              </div>
            </button>
          </div>
        </div>
      </section>

      <section className="bg-[#b7c4a8] px-5 py-24 sm:px-8 lg:px-14 lg:py-36">
        <div className="mx-auto max-w-[1400px]">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#3d594c]">
            Pengalaman Sgodean
          </p>
          <h2 className="mt-6 max-w-5xl font-display text-[30px] font-semibold leading-[1.06] tracking-[-0.04em] text-[#526b56] min-[390px]:text-4xl sm:text-6xl lg:text-[82px]">
            Satu mata air. Banyak cara untuk menikmati alam.
          </h2>

          <div className="mt-20 grid gap-5 lg:grid-cols-3">
            {[
              {
                icon: 'droplet' as IconName,
                number: '01',
                title: 'Air pegunungan mengalir alami',
                copy: 'Kolam diisi langsung dari mata air Lawu tanpa aroma kaporit yang menyengat.',
                image: '/assets/segodean-real/spring-tree.jpg',
              },
              {
                icon: 'leaf' as IconName,
                number: '02',
                title: 'Rimba memberi ruang untuk rehat',
                copy: 'Pepohonan tinggi, udara sejuk, dan gazebo teduh menemani waktu bersama.',
                image: '/assets/segodean-real/pool-wide.jpg',
              },
              {
                icon: 'users' as IconName,
                number: '03',
                title: 'Kunjungan terasa lebih nyaman',
                copy: 'Sistem kuota real-time membantu keluarga memilih waktu kunjungan terbaik.',
                image: '/assets/segodean-real/entrance-side.jpg',
              },
            ].map((feature) => (
              <article
                key={feature.number}
                className="group overflow-hidden rounded-2xl border border-[#526b56]/12 bg-[#e9e5d8]"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden">
                  <Image
                    src={feature.image}
                    alt={feature.title}
                    fill
                    unoptimized
                    sizes="(min-width: 1024px) 33vw, 100vw"
                    className="object-cover object-center transition duration-700 group-hover:scale-105"
                  />
                  <span className="absolute left-5 top-5 grid h-11 w-11 place-items-center rounded-full bg-[#526b56] text-[#b7c4a8]">
                    <Icon name={feature.icon} size={19} />
                  </span>
                </div>
                <div className="p-7">
                  <span className="text-[10px] font-bold text-[#557064]">{feature.number}</span>
                  <h3 className="mt-5 font-display text-2xl font-semibold leading-tight">
                    {feature.title}
                  </h3>
                  <p className="mt-4 text-sm leading-6 text-[#303a32]">{feature.copy}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <SpotlightSection />

      <section className="bg-[#f7f6f0] px-5 py-24 sm:px-8 lg:px-14 lg:py-36">
        <div className="mx-auto max-w-[1400px]">
          <div className="grid gap-10 lg:grid-cols-[.8fr_1.2fr] lg:gap-20">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#879b83]">
                Semua dalam satu perjalanan
              </p>
              <h2 className="mt-6 font-display text-4xl font-semibold leading-[1.04] tracking-[-0.045em] sm:text-6xl">
                Rencanakan sebelum berangkat.
              </h2>
            </div>
            <p className="max-w-2xl self-end text-lg leading-8 text-[#303a32]">
              Informasi kapasitas, tarif, peta kawasan, dan layanan pengunjung tersedia dalam satu
              portal yang mudah digunakan.
            </p>
          </div>

          <div className="mt-16 grid gap-5 lg:grid-cols-2">
            <button
              onClick={() => go('map')}
              className="group relative min-h-[380px] overflow-hidden rounded-2xl text-left sm:min-h-[520px]"
            >
              <Image
                src="/assets/segodean-real/parking-street.jpg"
                alt="Pemandangan kawasan wisata Magetan"
                fill
                unoptimized
                sizes="(min-width: 1024px) 50vw, 100vw"
                className="object-cover transition duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#3f5143]/90 via-[#3f5143]/15 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-8 text-white sm:p-10">
                <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#b7c4a8]">
                  Peta wisata
                </span>
                <h3 className="mt-4 max-w-md font-display text-3xl font-semibold">
                  Temukan Sgodean dari mana pun kamu berangkat.
                </h3>
                <span className="mt-7 inline-flex items-center gap-2 text-xs font-bold">
                  Buka peta interaktif <Icon name="arrow" size={15} />
                </span>
              </div>
            </button>

            <div className="grid gap-5">
              {[
                {
                  page: 'capacity' as Page,
                  icon: 'chart' as IconName,
                  label: 'Kapasitas aktual',
                  value: visitors === null ? 'Data belum tersedia' : `${800 - visitors} kuota tersisa`,
                  copy: 'Lihat kepadatan dan rekomendasi waktu kunjungan.',
                },
                {
                  page: 'pricing' as Page,
                  icon: 'ticket' as IconName,
                  label: 'Tarif Tiket',
                  value: 'Mulai Rp5.000',
                  copy: 'Tarif berdasarkan hari kunjungan, sama untuk semua usia.',
                },
                {
                  page: 'service' as Page,
                  icon: 'message' as IconName,
                  label: 'Pusat Bantuan',
                  value: 'Siap membantu',
                  copy: 'FAQ, reservasi rombongan, dan layanan pengunjung.',
                },
              ].map((item) => (
                <button
                  key={item.label}
                  onClick={() => go(item.page)}
                  className="group flex items-center justify-between gap-6 rounded-2xl border border-[#e9e5d8] bg-white p-6 text-left transition hover:-translate-y-1 hover:shadow-xl sm:p-8"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#e9e5d8] text-[#526b56]">
                    <Icon name={item.icon} size={20} />
                  </span>
                  <span className="flex-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#526b56]">
                      {item.label}
                    </span>
                    <span className="mt-1 block font-display text-xl font-bold">{item.value}</span>
                    <span className="mt-2 block text-xs leading-5 text-[#303a32]">{item.copy}</span>
                  </span>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#e9e5d8] transition group-hover:bg-[#526b56] group-hover:text-white">
                    <Icon name="arrow" size={15} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white px-5 py-24 sm:px-8 lg:px-14 lg:py-32">
        <div className="mx-auto max-w-[1400px]">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div>
              <span className="soft-badge">
                <Icon name="star" size={13} className="fill-current" /> Kenangan Pengunjung
              </span>
              <h2 className="mt-5 max-w-3xl font-display text-4xl font-semibold leading-[1.04] tracking-[-0.045em] sm:text-6xl">
                Cerita baik tumbuh di tempat yang tenang.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-7 text-[#303a32]">
              Foto dan ulasan pilihan dari wisatawan yang menikmati kesejukan Sgodean.
            </p>
          </div>
          <h3 className="mt-12 font-display text-lg font-semibold">Galeri awal Sgodean</h3>
          <p className="mt-1 text-xs text-[#526b56]">Konten pilihan dari galeri awal website.</p>
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-8 lg:grid-cols-5">
            {originalGallery.map((item) => <GalleryCircle key={item.id} item={item} />)}
          </div>
          <h3 className="mt-10 font-display text-lg font-semibold">Kenangan terbaru dari pengunjung</h3>
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-8 lg:grid-cols-5">
            {memories.slice(0, 5).map((item) => (
              <GalleryCircle key={item.id} item={item} />
            ))}
            {memories.length === 0 && <p className="col-span-full rounded-2xl bg-[#f7f6f0] p-6 text-sm text-[#526b56]">{galleryStatus === 'loading' ? 'Memuat kenangan…' : galleryStatus === 'error' ? 'Galeri belum tersedia. Silakan muat ulang.' : 'Belum ada kenangan yang disetujui. Bagikan kenangan pertamamu!'}</p>}
          </div>
          <div className="mt-14 flex flex-wrap gap-3">
            <button
              onClick={() => window.location.assign('/unggah-kenangan')}
              className="btn-3d-emerald rounded-full px-6 py-3 text-xs font-bold text-white"
            >
              <span className="flex items-center gap-2">
                <Icon name="camera" size={16} /> Tambah Kenangan
              </span>
            </button>
            <button
              onClick={() => go('gallery')}
              className="btn-3d-light rounded-full px-6 py-3 text-xs font-bold"
            >
              Lihat Semua Ulasan
            </button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden bg-[#3f5143] px-5 py-24 text-white sm:px-8 lg:px-14 lg:py-36">
        <div className="mx-auto max-w-[1400px]">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#b7c4a8]">
            Tiga langkah sederhana
          </p>
          <h2 className="mt-6 max-w-4xl font-display text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-6xl lg:text-[78px]">
            Dari rencana kecil menuju hari yang menyegarkan.
          </h2>
          <div className="mt-20 grid border-y border-white/10 md:grid-cols-3">
            {[
              ['01', 'Cek kuota', 'Pastikan kapasitas masih nyaman sebelum berangkat.'],
              ['02', 'Temukan lokasi', 'Ikuti rute menuju Desa Panekan dari peta interaktif.'],
              ['03', 'Datang & nikmati', 'Rasakan langsung jernihnya mata air Rimba Lawu.'],
            ].map(([number, title, copy]) => (
              <div
                key={number}
                className="border-b border-white/10 py-9 md:border-b-0 md:border-r md:px-8 md:first:pl-0 md:last:border-r-0"
              >
                <span className="text-xs font-bold text-[#b7c4a8]">{number}</span>
                <h3 className="mt-9 font-display text-2xl font-semibold">{title}</h3>
                <p className="mt-4 max-w-xs text-sm leading-6 text-white/45">{copy}</p>
              </div>
            ))}
          </div>
          <div className="mt-14 flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <p className="max-w-xl text-lg text-white/60">
              Sgodean Ngiliran buka pukul 07.00–17.00 WIB, kecuali Jumat Pahing (tutup).
            </p>
            <button
              onClick={() => go('capacity')}
              className="group flex w-fit items-center gap-4 rounded-full bg-[#b7c4a8] py-2 pl-6 pr-2 text-xs font-bold text-[#526b56]"
            >
              Cek ketersediaan sekarang
              <span className="grid h-9 w-9 place-items-center rounded-full bg-[#526b56] text-white transition group-hover:translate-x-1">
                <Icon name="arrow" size={15} />
              </span>
            </button>
          </div>
        </div>
      </section>
    </>
  )
}

function InfoGlass({ label, value, icon }: { label: string; value: string; icon: IconName }) {
  return (
    <div className="glass-card-3d rounded-2xl p-5 text-white">
      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[#b7c4a8]">
        <Icon name={icon} size={14} /> {label}
      </div>
      <div className="mt-2 font-display text-sm font-bold">{value}</div>
    </div>
  )
}

function GalleryCircle({ item }: { item: MemoryGalleryItem }) {
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [isOpen])

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="group flex w-full flex-col items-center rounded-2xl px-2 py-3 outline-none focus-visible:ring-2 focus-visible:ring-[#879b83] focus-visible:ring-offset-4"
        aria-label={`Buka kenangan dan ulasan dari ${item.name}`}
      >
        <div className="circle-frame-3d relative h-[116px] w-[116px] overflow-hidden rounded-full min-[390px]:h-[136px] min-[390px]:w-[136px] sm:h-[158px] sm:w-[158px]">
          <Image
            src={item.image}
            alt={`Kenangan ${item.name} di Sgodean Springs`}
            fill
            unoptimized
            sizes="158px"
            className="object-cover transition duration-500 group-hover:scale-110"
          />
          <div className="absolute inset-0 grid place-items-center bg-[#3f5143]/0 transition duration-300 group-hover:bg-[#3f5143]/38">
            <span className="flex translate-y-2 items-center gap-1.5 rounded-full bg-white/92 px-3 py-1.5 text-[9px] font-bold text-[#526b56] opacity-0 shadow-lg transition duration-300 group-hover:translate-y-0 group-hover:opacity-100">
              <Icon name="camera" size={12} />
              Lihat Kenangan
            </span>
          </div>
          <span className="absolute bottom-2 right-2 rounded-full bg-[#526b56]/85 px-2 py-1 text-[9px] font-bold text-white backdrop-blur">
            {item.photos} Foto
          </span>
        </div>
        <div className="mt-4 flex gap-0.5 text-[#d97706]">
          {Array.from({ length: item.rating }).map((_, index) => (
            <Icon key={index} name="star" size={13} className="fill-current" />
          ))}
        </div>
        <h3 className="mt-2 font-display text-sm font-bold">{item.name}</h3>
        <p className="text-[10px] text-[#526b56]">{item.city}</p>
        <p className="mt-2 line-clamp-2 max-w-[180px] text-center text-[10px] leading-4 text-[#303a32]">
          “{item.quote}”
        </p>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-[#3f5143]/88 p-4 backdrop-blur-md sm:p-8"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsOpen(false)
          }}
          role="dialog"
          aria-modal="true"
          aria-label={`Kenangan ${item.name}`}
        >
          <div className="relative grid max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl lg:grid-cols-[1.18fr_.82fr] lg:overflow-hidden">
            <div className="relative min-h-[220px] bg-[#526b56] sm:min-h-[340px] lg:min-h-[620px]">
              <Image
                src={item.image}
                alt={`Foto kenangan ${item.name} di Sgodean Springs`}
                fill
                unoptimized
                sizes="(min-width: 1024px) 520px, 100vw"
                className="object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#3f5143]/45 via-transparent to-black/10" />
              <span className="absolute bottom-5 left-5 rounded-full border border-white/20 bg-[#3f5143]/70 px-3 py-2 text-[10px] font-bold text-white backdrop-blur-md">
                Foto 1 dari {item.photos}
              </span>
            </div>
            <div className="flex flex-col justify-between p-7 sm:p-9">
              <div>
                <span className="soft-badge">
                  <Icon name="camera" size={13} /> Galeri Pengunjung
                </span>
                <div className="mt-7 flex gap-1 text-[#d97706]">
                  {Array.from({ length: item.rating }).map((_, index) => (
                    <Icon key={index} name="star" size={18} className="fill-current" />
                  ))}
                </div>
                <blockquote className="mt-5 font-display text-2xl font-bold leading-10 text-[#526b56]">
                  “{item.quote}”
                </blockquote>
                <div className="mt-8 border-t border-[#e9e5d8] pt-6">
                  <p className="font-display text-base font-bold">{item.name}</p>
                  <p className="mt-1 text-xs text-[#526b56]">{item.city ? 'Pengunjung dari ' + item.city : 'Pengunjung Sgodean'}</p>
                </div>
              </div>
              <div className="mt-10 rounded-2xl bg-[#e9e5d8] p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#526b56]">
                  Kenangan Sgodean
                </p>
                <p className="mt-2 text-xs leading-5 text-[#303a32]">
                  Album ini berisi {item.photos} foto perjalanan yang dibagikan oleh pengunjung.
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-[#3f5143]/70 text-white shadow-lg backdrop-blur-md transition hover:bg-[#3f5143]"
              aria-label="Tutup galeri"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>
      )}
    </>
  )
}

function MapPage({
  go,
  visitors,
  mapMode,
  setMapMode,
  scale,
  setScale,
}: {
  go: (page: Page) => void
  visitors: number | null
  mapMode: 'satellite' | 'terrain'
  setMapMode: (mode: 'satellite' | 'terrain') => void
  scale: number
  setScale: (value: number) => void
}) {
  const googleMapZoom = Math.max(12, Math.min(17, Math.round(14 + (scale - 1) * 10)))
  const googleMapType = mapMode === 'satellite' ? 'k' : 'p'
  const googleMapUrl = `https://www.google.com/maps?q=-7.630056,111.2735&z=${googleMapZoom}&t=${googleMapType}&output=embed`

  return (
    <section className="min-h-[calc(100vh-105px)] px-5 py-10 md:px-10 lg:px-20">
      <div className="mx-auto max-w-[1220px]">
        <PageTop go={go} badge="Citra Satelit Real-Life • Kabupaten Magetan" />
        <div className="mx-auto mb-9 max-w-2xl text-center">
          <h1 className="section-heading">Peta Wisata Kabupaten Magetan</h1>
          <p className="mt-3 text-sm text-[#303a32]">
            Eksplorasi Sgodean dan destinasi wisata di lereng Gunung Lawu.
          </p>
        </div>
        <div className="card-3d overflow-hidden rounded-2xl bg-[#e5e3df] sm:relative sm:h-[540px]">
          <div className="relative h-[340px] w-full sm:absolute sm:inset-0 sm:h-full">
            <iframe
              key={`${mapMode}-${googleMapZoom}`}
              src={googleMapUrl}
              title="Google Maps Sgodean Springs, Panekan"
              className="absolute inset-0 h-full w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/15 to-transparent" />
            <div className="absolute left-3 top-3 flex flex-col overflow-hidden rounded-lg border border-[#dadce0] bg-white text-[#3c4043] shadow-[0_1px_4px_rgba(0,0,0,.3)] sm:left-5 sm:top-5">
              <button
                onClick={() => setScale(Math.min(1.4, scale + 0.1))}
                className="grid h-10 w-10 place-items-center border-b border-[#e5e7eb] hover:bg-[#f8f9fa]"
                aria-label="Perbesar peta"
              >
                <Icon name="plus" size={16} />
              </button>
              <button
                onClick={() => setScale(Math.max(0.8, scale - 0.1))}
                className="grid h-10 w-10 place-items-center border-b border-[#e5e7eb] hover:bg-[#f8f9fa]"
                aria-label="Perkecil peta"
              >
                <Icon name="minus" size={16} />
              </button>
              <button
                onClick={() => setScale(1)}
                className="h-9 text-[10px] font-bold hover:bg-[#f8f9fa]"
              >
                Reset
              </button>
            </div>
            <div className="absolute right-3 top-3 flex rounded-md border border-[#dadce0] bg-white p-1 text-[10px] font-bold text-[#3c4043] shadow-[0_1px_4px_rgba(0,0,0,.3)] sm:right-5 sm:top-5">
              <button
                onClick={() => setMapMode('satellite')}
                className={`rounded px-3 py-2 ${mapMode === 'satellite' ? 'bg-[#1a73e8] text-white' : 'hover:bg-[#f8f9fa]'}`}
              >
                Satelit
              </button>
              <button
                onClick={() => setMapMode('terrain')}
                className={`rounded px-3 py-2 ${mapMode === 'terrain' ? 'bg-[#1a73e8] text-white' : 'hover:bg-[#f8f9fa]'}`}
              >
                Medan
              </button>
            </div>
          </div>
          <div className="border-t border-[#dadce0] bg-white p-5 sm:absolute sm:right-5 sm:top-20 sm:w-[340px] sm:rounded-xl sm:border sm:shadow-[0_2px_10px_rgba(0,0,0,.28)]">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-[#526b56]">
              <span>Fokus Lokasi Utama</span>
              <span className="text-[#303a32]">680 mdpl</span>
            </div>
            <h2 className="mt-2 font-display text-lg font-bold">Kolam Renang Sgodean</h2>
            <p className="mt-1 text-xs text-[#303a32]">
              7°37&apos;48.2&quot;S 111°16&apos;24.6&quot;E
            </p>
            <div className="mt-4 rounded-lg bg-[#e9e5d8] px-3 py-2 text-xs font-bold text-[#526b56]">
              ● Sisa Kuota: {visitors === null ? 'Belum tersedia' : `${800 - visitors} Orang`}
            </div>
            <a
              href={sgodeanContact.maps}
              target="_blank"
              rel="noreferrer"
              className="mt-4 block rounded-lg bg-[#1a73e8] px-4 py-3 text-center text-xs font-bold text-white shadow-sm hover:bg-[#1765cc]"
            >
              Buka Lokasi di Google Maps
            </a>
          </div>
        </div>
        <div className="dark-banner-3d mt-10 flex flex-col items-start justify-between gap-6 rounded-2xl p-8 text-white sm:flex-row sm:items-center">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#b7c4a8]">
              Langkah Berikutnya
            </p>
            <h2 className="mt-2 font-display text-xl font-bold">
              Siap Mengakses Layanan Sgodean?
            </h2>
          </div>
          <button
            onClick={() => go('portal')}
            className="btn-3d-emerald rounded-full px-7 py-3 text-xs font-bold text-white"
          >
            Pilih Layanan & Menu Utama
          </button>
        </div>
      </div>
    </section>
  )
}

function PortalPage({ go }: { go: (page: Page) => void }) {
  return (
    <section className="min-h-[calc(100vh-105px)] bg-[#526b56] pt-9 text-white">
      <div className="mx-auto flex max-w-[1500px] flex-col justify-between gap-4 px-5 pb-8 md:flex-row md:items-end md:px-10 lg:px-14">
        <div>
          <button onClick={() => go('map')} className="mb-5 text-xs font-bold text-white/60">
            ← Kembali ke Peta Magetan
          </button>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#b7c4a8]">
            Portal Layanan Terpadu
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold">Pilih Menu Utama Sgodean</h1>
        </div>
        <p className="text-xs text-[#b7c4a8]">Pilih salah satu panel untuk membuka layanan</p>
      </div>
      <div className="grid min-h-[600px] md:grid-cols-2 xl:grid-cols-5">
        {portalItems.map((item) => (
          <button
            key={item.page}
            onClick={() => go(item.page)}
            className="portal-panel group relative min-h-[280px] overflow-hidden border-t border-white/15 text-left sm:min-h-[370px] md:last:col-span-2 xl:border-l xl:last:col-span-1"
          >
            <Image
              src={item.image}
              alt={item.title}
              fill
              unoptimized
              sizes="(min-width: 1280px) 20vw, (min-width: 768px) 50vw, 100vw"
              className="object-cover opacity-65 transition duration-700 group-hover:scale-105 group-hover:opacity-80"
            />
            <div className="strip-overlay absolute inset-0" />
            <div className="absolute inset-x-0 bottom-0 p-7">
              <span
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[9px] font-bold uppercase"
                style={{ background: item.accent }}
              >
                <Icon name={item.icon} size={12} />
                {item.label}
              </span>
              <h2 className="mt-4 font-display text-xl font-extrabold uppercase leading-tight">
                {item.title}
              </h2>
              <p className="mt-3 text-xs leading-5 text-white/65">{item.copy}</p>
              <span
                className="mt-5 flex items-center gap-2 text-[10px] font-bold"
                style={{ color: item.accent }}
              >
                Buka Layanan <Icon name="arrow" size={13} />
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  )
}

function GalleryPage({
  items,
  stats,
  galleryStatus,
  filter,
  setFilter,
  go,
}: {
  items: MemoryGalleryItem[]
  stats: MemoryGalleryData
  galleryStatus: 'loading' | 'ready' | 'error'
  filter: number
  setFilter: (value: number) => void
  go: (page: Page) => void
}) {
  const [visible, setVisible] = useState(20)
  useEffect(() => setVisible(20), [filter])
  return (
    <section className="relative min-h-[calc(100vh-105px)] overflow-hidden bg-[#f7f6f0] px-5 py-10 md:px-10 lg:px-20">
      <div className="pointer-events-none absolute -left-20 top-40 h-64 w-64 rounded-full border border-[#879b83]/25" />
      <div className="pointer-events-none absolute -right-16 top-20 h-44 w-44 rounded-full bg-[#e9e5d8]/70" />
      <div className="relative mx-auto max-w-[1220px]">
        <PageTop go={go} badge="Arsip Kenangan Pengunjung" />
        <div className="mx-auto max-w-3xl py-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#e9e5d8] text-[#526b56]">
            <Icon name="leaf" size={21} />
          </span>
          <h1 className="mt-6 font-display text-4xl font-bold leading-tight tracking-[-0.04em] text-[#303a32] sm:text-5xl">
            Cerita indah dari setiap perjalanan.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-[#526b56]">
            Momen, cerita, dan pengalaman yang dibagikan oleh pengunjung Sgodean Springs.
          </p>
        </div>
        <div className="mx-auto mt-7 flex max-w-4xl flex-col items-center justify-between gap-6 rounded-2xl border border-[#b7c4a8] bg-[#e9e5d8] p-6 shadow-[0_10px_30px_rgba(82,107,86,.08)] sm:flex-row">
          <div className="flex items-center gap-3">
            <span className="font-display text-4xl font-bold text-[#303a32]">{stats.average === null ? "—" : stats.average.toFixed(1)}</span>
            <div>
              <div className="flex text-[#d97706]">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Icon key={i} name="star" size={13} className={i < Math.round(stats.average ?? 0) ? 'fill-current' : 'text-[#b7c4a8]'} />
                ))}
              </div>
              <p className="mt-1 text-[10px] font-medium text-[#526b56]">
                {stats.count} ulasan disetujui
              </p>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {[0, 5, 4, 3, 2, 1].map((value) => (
              <button
                key={value}
                onClick={() => setFilter(value)}
                className={`rounded-full border px-3 py-2 text-[10px] font-bold transition ${filter === value ? 'border-[#526b56] bg-[#526b56] text-white' : 'border-[#b7c4a8] bg-[#f7f6f0] text-[#526b56] hover:border-[#879b83]'}`}
              >
                {value === 0 ? 'Semua' : `${value} Bintang`}
              </button>
            ))}
          </div>
        </div>
        <h2 className="mt-12 font-display text-xl font-semibold">Galeri awal Sgodean</h2>
        <p className="mt-1 text-xs text-[#526b56]">Konten awal website, terpisah dari ulasan baru yang disetujui.</p>
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-8 sm:gap-y-14 lg:grid-cols-5">
          {originalGallery.filter(item => !filter || item.rating === filter).map(item => <GalleryCircle key={item.id} item={item} />)}
          {!originalGallery.some(item => !filter || item.rating === filter) && <p className="col-span-full text-sm text-[#526b56]">Tidak ada konten awal dengan rating ini.</p>}
        </div>
        <h2 className="mt-10 font-display text-xl font-semibold">Kenangan terbaru dari pengunjung</h2>
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-8 sm:gap-y-14 lg:grid-cols-5">
          {items.slice(0, visible).map((item) => (
            <GalleryCircle key={item.id} item={item} />
          ))}
          {items.length === 0 && <p className="col-span-full rounded-2xl bg-white p-6 text-center text-sm text-[#526b56]">{galleryStatus === 'loading' ? 'Memuat kenangan…' : galleryStatus === 'error' ? 'Galeri belum tersedia. Silakan muat ulang.' : filter ? 'Belum ada ulasan dengan rating ini.' : 'Belum ada kenangan yang disetujui.'}</p>}
        </div>
        <div className="mt-16 flex flex-wrap justify-center gap-3 border-t border-[#e9e5d8] pt-10 text-center">
          {visible < items.length && <button
            onClick={() => setVisible(n => n + 20)}
            className="btn-3d-light rounded-xl px-7 py-3 text-xs font-bold text-[#526b56]"
          >
            Muat Lebih Banyak
          </button>}
          <button
            onClick={() => window.location.assign('/unggah-kenangan')}
            className="btn-3d-emerald rounded-xl px-7 py-3 text-xs font-bold text-white"
          >
            <span className="flex items-center gap-2">
              <Icon name="camera" size={16} />
              Unggah Kenangan Baru
            </span>
          </button>
        </div>
      </div>
    </section>
  )
}

function CapacityPage({
  visitors,
  day,
  setDay,
  go,
}: {
  visitors: number | null
  day: string
  setDay: (day: string) => void
  go: (page: Page) => void
}) {
  const days = [
    ['Sen', 38],
    ['Sel', 32],
    ['Rab', 42],
    ['Kam', 46],
    ['Jum', 64],
    ['Sab', 92],
    ['Min', 86],
  ] as const
  return (
    <SubPageShell
      go={go}
      badge="Analitik Kapasitas aktual"
      title="Kapasitas & Prediksi Kunjungan"
    >
      <div className="grid gap-5 md:grid-cols-3">
        <MetricCard
          label="Pengunjung di Dalam"
          value={visitors === null ? '—' : String(visitors)}
          sub={visitors === null ? 'menunggu server lokal' : 'tercatat server lokal'}
          icon="users"
        />
        <MetricCard
          label="Sisa Kuota"
          value={visitors === null ? '—' : String(800 - visitors)}
          sub="dari kapasitas 800"
          icon="chart"
        />
        <MetricCard
          label="Status DSS"
          value={visitors === null ? 'Belum tersedia' : visitors >= 800 ? 'Penuh' : 'Tersedia'}
          sub="rekomendasi kunjungan"
          icon="shield"
          accent
        />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
        <div className="card-3d rounded-2xl p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#303a32]">
                Prediksi Mingguan
              </p>
              <h2 className="mt-1 font-display text-lg font-bold">Hari Ramai & Sepi</h2>
            </div>
            <span className="soft-badge">Prediksi simulasi</span>
          </div>
          <div className="mt-8 flex h-56 items-end gap-1.5 sm:gap-3">
            {days.map(([name, value]) => (
              <button
                key={name}
                onClick={() => setDay(name)}
                className="flex h-full flex-1 flex-col justify-end gap-2"
              >
                <span className="text-[9px] font-bold text-[#303a32]">{value}%</span>
                <span
                  className={`w-full rounded-t-lg transition-all ${value > 70 ? 'bg-[#d97706]' : 'bg-[#879b83]'} ${day === name ? 'opacity-100' : 'opacity-55'}`}
                  style={{ height: `${value}%` }}
                />
                <span className="text-[10px] font-bold">{name}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="dark-banner-3d rounded-2xl p-6 text-white">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#b7c4a8]">
            Contoh rekomendasi (simulasi)
          </p>
          <h2 className="mt-3 font-display text-2xl font-bold">
            {day === 'Sab' || day === 'Min' ? 'Datang lebih pagi' : 'Waktu kunjungan ideal'}
          </h2>
          <p className="mt-4 text-sm leading-6 text-white/60">
            {day === 'Sab' || day === 'Min'
              ? 'Kunjungan diprediksi meningkat setelah pukul 10.00 WIB. Datang antara 07.00–09.00 untuk pengalaman terbaik.'
              : 'Kepadatan relatif rendah sepanjang hari. Waktu terbaik antara 08.00–13.00 WIB.'}
          </p>
          <div className="mt-8 rounded-xl bg-white/8 p-4">
            <p className="text-[10px] text-white/40">Contoh prediksi untuk hari terpilih</p>
            <p className="mt-1 font-display text-2xl font-bold">{day}</p>
          </div>
        </div>
      </div>
    </SubPageShell>
  )
}

function FacilitiesPage({ go }: { go: (page: Page) => void }) {
  const zones = [
    ['Kolam Utama Dewasa', '65%', 'droplet'],
    ['Kolam Anak', '42%', 'users'],
    ['Gazebo Rimba Lawu', '78%', 'leaf'],
    ['Gerbang & Parkir', '34%', 'route'],
  ] as const
  return (
    <SubPageShell go={go} badge="Peta Zonasi & Fasilitas GIS" title="Peta Fasilitas Sgodean">
      <div className="grid gap-5 sm:grid-cols-2">
        {zones.map(([name, density, icon]) => (
          <button key={name} className="card-3d group rounded-2xl p-6 text-left">
            <div className="flex items-center justify-between">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#e9e5d8] text-[#526b56]">
                <Icon name={icon as IconName} />
              </span>
              <span className="text-xs font-bold text-[#303a32]">{density} terisi</span>
            </div>
            <h2 className="mt-8 font-display text-xl font-bold">{name}</h2>
            <div className="mt-4 h-2 rounded-full bg-[#e9e5d8]">
              <div className="h-full rounded-full bg-[#879b83]" style={{ width: density }} />
            </div>
            <p className="mt-4 flex items-center gap-2 text-xs font-bold text-[#879b83]">
              Lihat detail zona <Icon name="arrow" size={14} />
            </p>
          </button>
        ))}
      </div>
    </SubPageShell>
  )
}

function PricingPage({
  go,
  notify,
}: {
  go: (page: Page) => void
  notify: (message: string) => void
}) {
  const todayTariff = getSgodeanTariff(getTariffDateKey(new Date()))
  const prices = [
    {
      name: 'Hari Biasa',
      price: `Rp ${REGULAR_PRICE.toLocaleString('id-ID')}`,
      sub: 'Senin–Jumat, kecuali hari libur dan Jumat Pahing',
      icon: 'users' as IconName,
      tone: 'bg-white',
    },
    {
      name: 'Akhir Pekan & Libur',
      price: `Rp ${HOLIDAY_PRICE.toLocaleString('id-ID')}`,
      sub: 'Sabtu, Minggu, hari libur nasional dan cuti bersama',
      icon: 'calendar' as IconName,
      tone: 'bg-[#f0eee6]',
    },
    {
      name: 'Jumat Pahing',
      price: 'Tutup',
      sub: 'Tidak ada penjualan tiket',
      icon: 'shield' as IconName,
      tone: 'bg-[#dfe6dc]',
    },
  ]
  return (
    <SubPageShell
      go={go}
      badge="Tarif Tiket & Ulasan Wisatawan"
      title="Tarif yang Ramah untuk Semua"
    >
      <div className="relative mb-8 min-h-[260px] overflow-hidden rounded-2xl sm:min-h-[300px]">
        <Image
          src="/assets/segodean-real/pool-top.jpg"
          alt="Pemandangan kolam Sgodean Springs"
          fill
          unoptimized
          sizes="100vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#3f5143]/90 via-[#526b56]/48 to-transparent" />
        <div className="relative flex min-h-[260px] max-w-2xl flex-col justify-end p-6 text-white sm:min-h-[300px] sm:p-10">
          <span className="flex w-fit items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider backdrop-blur-md">
            <Icon name="ticket" size={13} />
            Tiket Sgodean Springs
          </span>
          <h2 className="mt-5 font-display text-3xl font-bold leading-tight sm:text-4xl">
            Sehari yang segar, dengan harga yang bersahabat.
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-6 text-white/75">
            Harga tiket per orang sama untuk semua usia. Tarif hari ini: {todayTariff.price === null
              ? todayTariff.label
              : `Rp ${todayTariff.price.toLocaleString('id-ID')} (${todayTariff.label})`}.
            Jam operasional 07.00–17.00 WIB; tutup setiap Jumat Pahing.
          </p>
        </div>
        <span className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full border border-white/20" />
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {prices.map((item, index) => (
          <div
            key={item.name}
            className={`relative overflow-hidden rounded-2xl border p-7 shadow-[0_10px_24px_rgba(82,107,86,.08)] ${item.tone} ${
              index === 2 ? 'border-[#879b83] ring-1 ring-[#879b83]/30' : 'border-[#e0ddd0]'
            }`}
          >
            {index === 2 && (
              <span className="absolute right-4 top-4 rounded-full bg-[#526b56] px-2.5 py-1 text-[8px] font-bold uppercase tracking-wider text-white">
                Jadwal tutup
              </span>
            )}
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#526b56] text-white">
              <Icon name={item.icon} size={19} />
            </span>
            <p className="mt-8 text-[10px] font-bold uppercase tracking-[0.16em] text-[#526b56]">
              {item.name}
            </p>
            <p className="mt-3 font-display text-3xl font-bold text-[#303a32]">{item.price}</p>
            <p className="mt-2 text-xs text-[#526b56]">{item.sub}</p>
            <button
              onClick={() => notify(`${item.name}: ${item.price} per orang.`)}
              disabled={index === 2}
              className={`mt-8 w-full rounded-xl px-4 py-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-60 ${
                index === 2
                  ? 'btn-3d-emerald text-white'
                  : 'border border-[#879b83] bg-[#f7f6f0] text-[#526b56]'
              }`}
            >
              {index === 2 ? 'Tidak beroperasi' : 'Lihat tarif'}
            </button>
          </div>
        ))}
      </div>
      <div className="mt-8 grid overflow-hidden rounded-2xl border border-[#b7c4a8] bg-[#e9e5d8] shadow-[0_12px_30px_rgba(82,107,86,.08)] lg:grid-cols-[.72fr_1.28fr]">
        <div className="relative min-h-[280px]">
          <Image
            src="/assets/segodean-real/signature-drinks.jpg"
            alt="Kenangan menikmati minuman di Sgodean Springs"
            fill
            unoptimized
            sizes="(min-width: 1024px) 42vw, 100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#3f5143]/70 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-6 text-white">
            <Icon name="camera" size={20} />
            <p className="mt-3 font-display text-lg font-bold">Setiap kunjungan punya cerita.</p>
          </div>
        </div>
        <div className="p-6 sm:p-8">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#526b56]">
            Ulasan Pengunjung
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold">Bagikan Pengalamanmu</h2>
          <p className="mt-2 text-xs leading-5 text-[#526b56]">
            Ceritakan momen favoritmu agar pengunjung lain dapat mengenal Sgodean lebih dekat.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <input className="input-3d rounded-xl px-4 py-3 text-sm" placeholder="Nama Anda" />
            <select className="input-3d rounded-xl px-4 py-3 text-sm">
              <option>5 Bintang</option>
              <option>4 Bintang</option>
              <option>3 Bintang</option>
            </select>
            <textarea
              className="input-3d min-h-28 rounded-xl px-4 py-3 text-sm sm:col-span-2"
              placeholder="Tulis ulasan..."
            />
          </div>
          <button
            onClick={() => notify('Terima kasih, ulasan Anda telah dikirim.')}
            className="btn-3d-emerald mt-5 rounded-xl px-6 py-3 text-xs font-bold text-white"
          >
            Kirim Ulasan
          </button>
        </div>
      </div>
    </SubPageShell>
  )
}

const SYNC_STATUS_META: Record<
  CashierTransaction['syncStatus'],
  { label: string; className: string }
> = {
  Synced: {
    label: 'Berhasil disinkronkan',
    className: 'bg-[#e9e5d8] text-[#526b56]',
  },
  Pending: {
    label: 'Menunggu sinkronisasi',
    className: 'border border-amber-200 bg-amber-50 text-amber-800',
  },
  Failed: {
    label: 'Sinkronisasi gagal',
    className: 'border border-red-200 bg-red-50 text-red-700',
  },
}

function getJakartaParts(date: Date) {
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
  const timeLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
  return {
    dateKey,
    dateCompact: dateKey.replaceAll('-', ''),
    timeLabel: `${timeLabel} WIB`,
    timestamp: `${dateKey} ${timeLabel} WIB`,
  }
}

function splitDisplayTimestamp(timestamp: string) {
  const match = timestamp.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\s*WIB)?$/i)
  if (match) {
    return { date: match[1], time: `${match[2]} WIB` }
  }
  return { date: timestamp, time: '-' }
}

function CashierPage({
  go,
  isAdmin,
  visitors,
  setVisitors,
  requestAdmin,
  onLogout,
  onSessionExpired,
  notify,
}: {
  go: (page: Page) => void
  isAdmin: boolean
  visitors: number | null
  setVisitors: React.Dispatch<React.SetStateAction<number | null>>
  requestAdmin: () => void
  onLogout: () => void
  onSessionExpired: () => void
  notify: (message: string) => void
}) {
  const tariff = getSgodeanTariff(getTariffDateKey(new Date()))
  const tickets = [
    { id: 'TKT-001', name: 'Dewasa', price: tariff.price ?? 0, active: true },
    { id: 'TKT-002', name: 'Anak-anak', price: tariff.price ?? 0, active: true },
  ]
  const [activeTab, setActiveTab] = useState<'overview' | 'new' | 'history' | 'sync'>('new')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [selectedTicketId, setSelectedTicketId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [payment, setPayment] = useState<'Tunai' | 'QRIS' | ''>('')
  const [manualOffline, setManualOffline] = useState(false)
  const [apiConnected, setApiConnected] = useState<boolean | null>(null)
  const [connectionError, setConnectionError] = useState('')
  const [sheetHealth, setSheetHealth] = useState<{ mainTab?: string; todayTab?: string }>({})
  const [isSyncing, setIsSyncing] = useState(false)
  const [search, setSearch] = useState('')
  const [receipt, setReceipt] = useState<CashierTransaction | null>(null)
  const localEntry = useLocalEntry()
  const [transactions, setTransactions] = useState<CashierTransaction[]>(() => {
    if (typeof window === 'undefined') return []
    const saved = window.localStorage.getItem('segodean-pos-transactions')
    if (saved) {
      try {
        return JSON.parse(saved) as CashierTransaction[]
      } catch {
        return []
      }
    }
    return []
  })

  useEffect(() => {
    window.localStorage.setItem('segodean-pos-transactions', JSON.stringify(transactions))
  }, [transactions])

  useEffect(() => {
    setTransactions(current => {
      const fresh = localEntry.tickets
      const ids = new Set(fresh.map(item => item.id))
      const merged = [...fresh, ...current.filter(item => !ids.has(item.id))]
      return JSON.stringify(current) === JSON.stringify(merged) ? current : merged
    })
    setReceipt(current => {
      if (!current) return current
      const fresh = localEntry.tickets.find(item => item.id === current.id)
      return fresh ? (fresh.status === 'Canceled' ? null : fresh) : current
    })
  }, [localEntry.tickets])

  useEffect(() => {
    if (!isAdmin || manualOffline) return
    let active = true
    async function autoSync() {
      try {
        const result = await syncCapacityQueue()
        if (!active) return
        if (result.status === 'ok') {
          setApiConnected(true)
          setConnectionError('')
          void localEntry.refresh()
        } else if (result.status === 'pending') {
          setApiConnected(false)
          setConnectionError(result.error || 'Google Sheets belum terhubung.')
        }
      } catch {
        if (active) setApiConnected(false)
      }
    }
    void autoSync()
    const timer = window.setInterval(() => void autoSync(), 30000)
    return () => { active = false; window.clearInterval(timer) }
  }, [isAdmin, manualOffline, localEntry.refresh])

  const checkConnection = async (showFeedback = false) => {
    if (!isAdmin) {
      setApiConnected(null)
      setConnectionError('Masuk sebagai Pengelola untuk menghubungkan Google Sheets.')
      if (showFeedback) {
        requestAdmin()
      }
      return
    }

    try {
      const response = await fetch('/api/google-sheets', {
        credentials: 'same-origin',
      })
      const result = (await response.json()) as {
        connected?: boolean
        mainTab?: string
        todayTab?: string
        error?: string
      }
      if (response.status === 401) {
        setApiConnected(false)
        setConnectionError(result.error ?? 'Sesi pengelola telah berakhir.')
        onSessionExpired()
        if (showFeedback) notify(result.error ?? 'Sesi pengelola telah berakhir.')
        return
      }
      const connected = response.ok && result.connected === true
      setApiConnected(connected)
      setConnectionError(connected ? '' : (result.error ?? 'Google Sheets belum terhubung.'))
      if (connected) {
        setSheetHealth({ mainTab: result.mainTab, todayTab: result.todayTab })
        if (showFeedback) notify('Koneksi Google Sheets aktif.')
      } else if (showFeedback) {
        notify(result.error ?? 'Google Sheets belum dapat diakses.')
      }
    } catch {
      setApiConnected(false)
      setConnectionError('Tidak dapat menghubungi server sinkronisasi.')
      if (showFeedback) notify('Tidak dapat menghubungi server sinkronisasi.')
    }
  }

  useEffect(() => {
    if (isAdmin) {
      void checkConnection(false)
    } else {
      setApiConnected(null)
      setConnectionError('Masuk sebagai Pengelola untuk memeriksa koneksi Google Sheets.')
    }
  }, [isAdmin])

  const isOnline = !manualOffline && apiConnected !== false
  const selectedTicket = tickets.find((ticket) => ticket.id === selectedTicketId)
  const remaining = visitors === null ? 0 : Math.max(0, 800 - visitors)
  const total = (selectedTicket?.price ?? 0) * quantity
  const validTransactions = transactions.filter((transaction) => transaction.status === 'Valid')
  const revenue = validTransactions.reduce((sum, transaction) => sum + transaction.total, 0)
  const cashRevenue = validTransactions
    .filter((transaction) => transaction.payment === 'Tunai')
    .reduce((sum, transaction) => sum + transaction.total, 0)
  const qrisRevenue = revenue - cashRevenue
  const pendingTransactions = transactions.filter(
    (transaction) => transaction.syncStatus === 'Pending',
  )
  const failedTransactions = transactions.filter(
    (transaction) => transaction.syncStatus === 'Failed',
  )
  const unsyncedTransactions = transactions.filter(
    (transaction) => transaction.syncStatus !== 'Synced',
  )
  const pendingCount = pendingTransactions.length
  const failedCount = failedTransactions.length
  const unsyncedCount = unsyncedTransactions.length
  const filteredTransactions = transactions.filter((transaction) =>
    `${transaction.id} ${transaction.category} ${transaction.payment}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  )

  const rupiah = (value: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(value)

  const syncTransactions = async (items: CashierTransaction[]) => {
    const response = await fetch('/api/google-sheets', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Segodean-POS',
      },
      body: JSON.stringify({ transactions: items }),
    })
    const result = (await response.json()) as {
      syncedIds?: string[]
      error?: string
      dailyTabs?: string[]
    }
    if (response.status === 401) {
      onSessionExpired()
      throw new Error(result.error ?? 'Sesi pengelola berakhir. Silakan masuk kembali.')
    }
    if (!response.ok || !result.syncedIds) {
      throw new Error(result.error ?? 'Sinkronisasi Google Sheets gagal.')
    }
    setApiConnected(true)
    setConnectionError('')
    return new Set(result.syncedIds)
  }

  const markSynced = (syncedIds: Set<string>) => {
    setTransactions((current) =>
      current.map((transaction) =>
        syncedIds.has(transaction.id)
          ? { ...transaction, syncStatus: 'Synced' as const, syncError: undefined }
          : transaction,
      ),
    )
    setReceipt((current) =>
      current && syncedIds.has(current.id)
        ? { ...current, syncStatus: 'Synced', syncError: undefined }
        : current,
    )
  }

  const markFailed = (targetIds: Set<string>, errorMessage: string) => {
    setApiConnected(false)
    setConnectionError(errorMessage)
    setTransactions((current) =>
      current.map((transaction) =>
        targetIds.has(transaction.id)
          ? { ...transaction, syncStatus: 'Failed' as const, syncError: errorMessage }
          : transaction,
      ),
    )
    setReceipt((current) =>
      current && targetIds.has(current.id)
        ? { ...current, syncStatus: 'Failed', syncError: errorMessage }
        : current,
    )
  }

  const acceptLocalSale = (result: Awaited<ReturnType<typeof localEntry.submit>>) => {
    const transaction = result.transaction
    setTransactions(current => [transaction, ...current.filter(item => item.id !== transaction.id)])
    setVisitors(result.snapshot?.inside ?? null)
    if (transaction.status === 'Valid') setReceipt(transaction)
    setSelectedTicketId('')
    setQuantity(1)
    setPayment('')
    notify(transaction.status === 'Valid' ? 'Transaksi tersimpan di server lokal. Menunggu sinkronisasi Google Sheets.' : 'Transaksi ini sudah dibatalkan; periksa riwayat.')
    if (!manualOffline) {
      void syncCapacityQueue().then(result => {
        if (result.status === 'ok') {
          setApiConnected(true)
          setConnectionError('')
          void localEntry.refresh()
        } else if (result.status === 'pending') {
          setApiConnected(false)
          setConnectionError(result.error || 'Google Sheets belum terhubung.')
        }
      }).catch(() => setApiConnected(false))
    }
  }

  const saveTransaction = async () => {
    if (!isAdmin) { requestAdmin(); return }
    if (!localEntry.connected || visitors === null || localEntry.pending) {
      notify('Server kapasitas belum siap atau ada transaksi tertunda.')
      return
    }
    if (!selectedTicket || !payment || !Number.isInteger(quantity) || quantity < 1) {
      notify('Pilih kategori, jumlah tiket, dan metode pembayaran.')
      return
    }
    if (quantity > remaining) {
      notify(`Jumlah tiket melebihi sisa kuota: ${remaining} orang.`)
      return
    }
    if (tariff.price === null || selectedTicket.price !== tariff.price) {
      notify('Periksa tarif tiket kembali.')
      return
    }
    try {
      acceptLocalSale(await localEntry.submit({
        ticketId: selectedTicket.id, quantity, payment, expectedPrice: selectedTicket.price,
      }))
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Transaksi belum dikonfirmasi.')
    }
  }

  const retryLocalSale = async () => {
    try { acceptLocalSale(await localEntry.submit()) }
    catch (error) { notify(error instanceof Error ? error.message : 'Transaksi belum dikonfirmasi.') }
  }

  const cancelTransaction = async (id: string) => {
    if (!isAdmin) {
      requestAdmin()
      return
    }
    const target = transactions.find((transaction) => transaction.id === id)
    if (!target || target.status === 'Canceled') return
    if (target.localManaged) {
      if (!window.confirm('Batalkan pembayaran tiket ini? Kapasitas tidak berubah otomatis; catat pengunjung yang keluar melalui Kasir OUT.')) return
      try {
        const canceled = await localEntry.cancel(id)
        setTransactions(current => current.map(item => item.id === id ? canceled : item))
        setReceipt(current => current?.id === id ? null : current)
        notify('Pembatalan pembayaran tersimpan. Kuota mengikuti kondisi pengunjung aktual.')
        if (!manualOffline) void syncCapacityQueue().then(() => localEntry.refresh()).catch(() => {})
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Pembatalan belum dikonfirmasi.')
      }
      return
    }
    const canceledTransaction: CashierTransaction = {
      ...target,
      status: 'Canceled',
      syncStatus: 'Pending',
      syncError: undefined,
    }
    setTransactions((current) =>
      current.map((transaction) => (transaction.id === id ? canceledTransaction : transaction)),
    )

    if (manualOffline) {
      notify(`Transaksi ${id} dibatalkan dan menunggu sinkronisasi.`)
      return
    }

    try {
      const syncedIds = await syncTransactions([canceledTransaction])
      markSynced(syncedIds)
      notify(`Transaksi ${id} dibatalkan dan Google Sheets diperbarui.`)
    } catch (error) {
      const message =
        error instanceof Error ? error.message : `Sinkronisasi pembatalan ${id} gagal.`
      markFailed(new Set([id]), message)
      notify(message)
    }
  }

  const runSyncBatch = async (items: CashierTransaction[]) => {
    if (!isAdmin) {
      requestAdmin()
      return
    }
    if (manualOffline) {
      notify('Matikan Mode Offline terlebih dahulu untuk menyinkronkan antrean.')
      return
    }
    if (isSyncing) return
    const legacyItems = items.filter(item => !item.localManaged)
    const targetIds = new Set(legacyItems.map(item => item.id))
    setIsSyncing(true)
    try {
      const local = await syncCapacityQueue()
      await localEntry.refresh()
      if (local.status === 'pending') {
        setApiConnected(false)
        setConnectionError(local.error || 'Google Sheets belum terhubung.')
      } else if (local.status === 'ok') {
        setApiConnected(true)
        setConnectionError('')
      }
      let legacySynced = 0
      if (local.status === 'ok' || local.status === 'idle') {
        for (let i = 0; i < legacyItems.length; i += 100) {
          const syncedIds = await syncTransactions(legacyItems.slice(i, i + 100))
          markSynced(syncedIds)
          legacySynced += syncedIds.size
        }
      }
      notify(syncQueueMessage(local) + (legacySynced ? ' ' + legacySynced + ' transaksi lama tersinkron.' : ''))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sinkronisasi belum tersedia.'
      if (targetIds.size) markFailed(targetIds, message)
      notify(message)
    } finally {
      setIsSyncing(false)
    }
  }

  const syncPending = async () => {
    await runSyncBatch(unsyncedTransactions)
  }

  const retryTransaction = async (transaction: CashierTransaction) => {
    await runSyncBatch([transaction])
  }

  const exportCsv = () => {
    const rows = [
      [
        'ID_Transaksi',
        'Tanggal_Transaksi',
        'Waktu_Transaksi',
        'ID_Tiket',
        'Kategori',
        'Harga',
        'Qty',
        'Metode',
        'Total',
        'Status_Sync',
        'Status',
      ],
      ...transactions.map((transaction) => {
        const { date, time } = splitDisplayTimestamp(transaction.timestamp)
        return [
          transaction.id,
          date,
          time,
          transaction.ticketId,
          transaction.category,
          transaction.unitPrice,
          transaction.quantity,
          transaction.payment,
          transaction.total,
          SYNC_STATUS_META[transaction.syncStatus].label,
          transaction.status,
        ]
      }),
    ]
    const csv = rows.map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    link.download = `sgodean-transaksi-${getJakartaParts(new Date()).dateKey}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
    notify('Data transaksi berhasil diekspor.')
  }

  const dashboardTitle = {
    overview: 'Dashboard Overview',
    new: 'Transaksi Baru + Live Sheet',
    history: 'Riwayat Transaksi',
    sync: 'Status Sinkronisasi',
  }[activeTab]

  const selectTab = (tab: typeof activeTab) => {
    setActiveTab(tab)
    setDrawerOpen(false)
  }

  const renderSidebarContent = (showCloseButton: boolean) => (
    <>
      <div className="flex items-center justify-between border-b border-white/10 p-5">
        <button
          onClick={() => {
            setDrawerOpen(false)
            go('home')
          }}
          className="flex items-center gap-3 text-left"
        >
          <span className="logo-bevel grid h-10 w-10 place-items-center rounded-xl">
            <Icon name="leaf" size={19} />
          </span>
          <span>
            <span className="block font-display text-sm font-bold">SGODEAN NGILIRAN.</span>
            <span className="mt-1 block text-[9px] text-[#b7c4a8]">{localEntry.connected ? '● Server lokal terhubung' : '○ Server lokal belum siap'}</span>
          </span>
        </button>
        {showCloseButton && (
          <button
            onClick={() => setDrawerOpen(false)}
            className="grid h-9 w-9 place-items-center rounded-lg border border-white/15 text-white/80 hover:bg-white/10"
            aria-label="Tutup menu kasir"
          >
            <Icon name="close" size={17} />
          </button>
        )}
      </div>
      <div className="border-b border-white/10 px-5 py-5">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg border border-[#879b83]/40 bg-[#526b56] text-[#b7c4a8]">
            <Icon name="ticket" size={17} />
          </span>
          <div>
            <p className="text-[11px] font-bold">POS KASIR</p>
            <p className="text-[9px] text-white/35">Loket Sgodean</p>
          </div>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
        {[
          ['overview', 'chart', 'Dashboard Overview'],
          ['new', 'ticket', 'Transaksi Baru + Sheet'],
          ['history', 'clock', 'Riwayat Transaksi'],
          ['sync', 'cloud', 'Status Sinkronisasi'],
        ].map(([id, icon, label]) => (
          <button
            key={id}
            onClick={() => selectTab(id as typeof activeTab)}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[10px] font-bold transition ${
              activeTab === id
                ? 'border border-[#879b83]/50 bg-[#526b56] text-white'
                : 'text-white/58 hover:bg-white/6 hover:text-white'
            }`}
          >
            <Icon name={icon as IconName} size={15} />
            <span className="flex-1">{label}</span>
            {id === 'sync' && unsyncedCount > 0 && (
              <span
                className={`grid h-5 min-w-5 place-items-center rounded-full px-1 text-[8px] font-bold ${
                  failedCount > 0 ? 'bg-red-500 text-white' : 'bg-amber-500 text-[#526b56]'
                }`}
              >
                {unsyncedCount}
              </span>
            )}
          </button>
        ))}
        <div className="my-4 border-t border-white/10" />
        {[
          ['Master Tiket', 'ticket'],
          ['Kapasitas Kolam', 'users'],
          ['Profil Kasir', 'shield'],
        ].map(([label, icon]) => (
          <button
            key={label}
            onClick={() => {
              setDrawerOpen(false)
              if (label === 'Kapasitas Kolam') {
                if (localEntry.role === 'pengelola') window.location.assign('/pengaturan-kapasitas')
                else selectTab('overview')
                return
              }
              notify(`${label} tersedia pada ringkasan dashboard.`)
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[10px] font-bold text-white/45 hover:bg-white/6 hover:text-white"
          >
            <Icon name={icon as IconName} size={15} />
            {label}
          </button>
        ))}
        {localEntry.role === 'pengelola' && (
          <a href="/moderasi-kenangan" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[10px] font-bold text-white/70 hover:bg-white/6 hover:text-white">
            <Icon name="camera" size={15} /> Moderasi Kenangan
          </a>
        )}
      </nav>
      <div className="border-t border-white/10 p-4">
        <div className="rounded-xl bg-white/6 p-3">
          <div className="flex justify-between text-[9px] text-white/45">
            <span>Sisa Kuota</span>
            <span className="font-bold text-[#b7c4a8]">{visitors === null ? '—' : remaining}/800</span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#b7c4a8]"
              style={{ width: `${(remaining / 800) * 100}%` }}
            />
          </div>
        </div>
      </div>
    </>
  )

  return (
    <section className="min-h-screen bg-[#f7f6f0]">
      <div className="flex min-h-screen">
        <aside className="hidden w-[230px] shrink-0 flex-col bg-[#3f5143] text-white lg:flex">
          {renderSidebarContent(false)}
        </aside>

        {drawerOpen && (
          <div
            className="fixed inset-0 z-[60] flex bg-[#0b241b]/60 backdrop-blur-sm lg:hidden"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setDrawerOpen(false)
            }}
          >
            <aside className="flex h-full w-[260px] max-w-[82vw] flex-col bg-[#3f5143] text-white shadow-2xl">
              {renderSidebarContent(true)}
            </aside>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 border-b border-[#e9e5d8] bg-white">
            <div className="flex min-h-[74px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  onClick={() => setDrawerOpen(true)}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#e9e5d8] text-[#526b56] lg:hidden"
                  aria-label="Buka menu sidebar kasir"
                >
                  <Icon name="menu" size={18} />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate font-display text-sm font-bold sm:text-base">
                    {dashboardTitle}
                  </h1>
                  <p className="mt-0.5 truncate text-[9px] text-[#526b56]">
                    {new Intl.DateTimeFormat('id-ID', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                      timeZone: 'Asia/Jakarta',
                    }).format(new Date())}{' '}
                    • Kasir aktif: {localEntry.cashierName || 'Memuat akun'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`hidden items-center gap-1.5 rounded-full px-3 py-2 text-[9px] font-bold sm:flex ${
                    !isAdmin
                      ? 'bg-[#e9e5d8] text-[#526b56]'
                      : manualOffline
                        ? 'bg-amber-50 text-amber-800'
                        : apiConnected === false
                          ? 'bg-red-50 text-red-700'
                          : 'bg-[#e9e5d8] text-[#526b56]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      !isAdmin
                        ? 'bg-[#879b83]'
                        : manualOffline
                          ? 'bg-amber-500'
                          : apiConnected === false
                            ? 'bg-red-500'
                            : 'bg-[#879b83]'
                    }`}
                  />
                  {!isAdmin
                    ? 'Mode Pengunjung'
                    : manualOffline
                      ? 'Menunggu sinkronisasi'
                      : apiConnected === false
                        ? 'Sinkronisasi gagal'
                        : 'Berhasil disinkronkan'}
                </span>
                <button
                  onClick={() => (isAdmin ? onLogout() : requestAdmin())}
                  className="btn-3d-light shrink-0 rounded-lg px-3 py-2 text-[9px] font-bold"
                >
                  {isAdmin ? 'Keluar' : 'Masuk'}
                </button>
                <button
                  onClick={() => go('home')}
                  className="btn-3d-light shrink-0 rounded-lg px-3 py-2 text-[9px] font-bold"
                >
                  Halaman Publik
                </button>
              </div>
            </div>
          </header>

          <div className="p-4 sm:p-6">
            <div className="dark-banner-3d mb-6 flex flex-col justify-between gap-4 rounded-2xl p-4 text-white sm:flex-row sm:items-center lg:hidden">
              <div className="flex flex-wrap gap-2">
                {[
                  ['overview', 'Ringkasan'],
                  ['new', 'Transaksi Baru + Sheet'],
                  ['history', 'Riwayat'],
                  ['sync', `Sinkronisasi${unsyncedCount ? ` (${unsyncedCount})` : ''}`],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setActiveTab(id as typeof activeTab)}
                    className={`rounded-lg px-3 py-2 text-[11px] font-bold sm:px-4 sm:py-2.5 ${activeTab === id ? 'bg-[#879b83] text-white' : 'bg-white/8 text-white/65 hover:bg-white/12'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-bold">
                <span
                  className={`h-2 w-2 rounded-full ${
                    manualOffline
                      ? 'bg-amber-400'
                      : apiConnected === false
                        ? 'bg-red-400'
                        : 'bg-[#b7c4a8]'
                  }`}
                />
                <span>
                  {manualOffline
                    ? 'Mode Antre Offline'
                    : apiConnected === false
                      ? 'Koneksi Sheets Bermasalah'
                      : 'Spreadsheet Terhubung'}
                </span>
                <button
                  onClick={() => setManualOffline((value) => !value)}
                  className="rounded-full border border-white/15 px-3 py-1.5"
                >
                  {manualOffline ? 'Aktifkan Sync' : 'Mode Offline'}
                </button>
              </div>
            </div>

            {activeTab === 'overview' && (
              <>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  <MetricCard
                    label="Pendapatan Hari Ini"
                    value={rupiah(revenue)}
                    sub={`${validTransactions.length} transaksi valid`}
                    icon="chart"
                  />
                  <MetricCard
                    label="Pengunjung di dalam"
                    value={visitors === null ? '—' : String(visitors)}
                    sub={visitors === null ? 'menunggu server lokal' : 'tercatat server lokal'}
                    icon="users"
                  />
                  <MetricCard
                    label="Sisa Kuota"
                    value={visitors === null ? '—' : String(remaining)}
                    sub={`dari kapasitas 800`}
                    icon="shield"
                  />
                  <MetricCard
                    label="Antrean Sinkronisasi"
                    value={`${unsyncedCount}`}
                    sub={`${pendingCount} menunggu • ${failedCount} gagal`}
                    icon="cloud"
                    accent
                  />
                </div>
                <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_.72fr]">
                  <div className="card-3d rounded-2xl p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#303a32]">
                          Pembayaran Hari Ini
                        </p>
                        <h2 className="mt-1 font-display text-lg font-bold">Tunai vs QRIS</h2>
                      </div>
                      <button
                        onClick={() => setActiveTab('new')}
                        className="btn-3d-emerald rounded-lg px-4 py-2.5 text-[10px] font-bold text-white"
                      >
                        + Transaksi Baru
                      </button>
                    </div>
                    <div className="mt-8 space-y-6">
                      {[
                        ['Tunai', cashRevenue, '#879b83'],
                        ['QRIS', qrisRevenue, '#d97706'],
                      ].map(([label, value, color]) => {
                        const numericValue = value as number
                        return (
                          <div key={label as string}>
                            <div className="mb-2 flex justify-between text-xs">
                              <span className="font-bold">{label}</span>
                              <span className="font-display font-bold">{rupiah(numericValue)}</span>
                            </div>
                            <div className="h-3 rounded-full bg-[#e9e5d8]">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: revenue ? `${(numericValue / revenue) * 100}%` : '0%',
                                  backgroundColor: color as string,
                                }}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                  <div className="dark-banner-3d rounded-2xl p-6 text-white">
                    <div className="flex items-center gap-3">
                      <Icon name={isAdmin ? 'shield' : 'lock'} className="text-[#b7c4a8]" />
                      <h2 className="font-display font-bold">Status Akses Kasir</h2>
                    </div>
                    <p className="mt-3 text-xs leading-5 text-white/50">
                      {isAdmin
                        ? 'Mode Pengelola aktif. Transaksi, pembatalan, dan sinkronisasi tersedia.'
                        : 'Masuk sebagai pengelola untuk membuka seluruh fitur transaksi POS.'}
                    </p>
                    {!isAdmin && (
                      <button
                        onClick={requestAdmin}
                        className="btn-3d-emerald mt-6 w-full rounded-xl px-4 py-3 text-xs font-bold text-white"
                      >
                        Masuk sebagai Pengelola
                      </button>
                    )}
                    {isAdmin && (
                      <div className="mt-6 flex flex-col gap-2">
                        <button
                          onClick={() => setActiveTab('new')}
                          className="w-full rounded-xl border border-white/15 bg-white/8 px-4 py-3 text-xs font-bold"
                        >
                          Buka Loket Transaksi
                        </button>
                        <button
                          onClick={onLogout}
                          className="w-full rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold text-white/75 hover:bg-white/10"
                        >
                          Keluar Sesi Pengelola
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'new' && (
              <div className="grid gap-6 xl:grid-cols-[.78fr_1.22fr]">
                <div className="card-3d rounded-2xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#879b83]">
                        Point of Sale
                      </p>
                      <h2 className="mt-1 font-display text-xl font-bold">Transaksi Tiket Baru</h2>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${remaining ? 'bg-[#e9e5d8] text-[#526b56]' : 'bg-red-50 text-red-700'}`}
                    >
                      {visitors === null ? 'DATA BELUM SIAP' : remaining ? `${remaining} kuota tersisa` : 'KUOTA PENUH'}
                    </span>
                  </div>
                  <p className="mt-4 text-xs font-semibold text-[#526b56]">
                    {tariff.price === null ? tariff.label : `Tarif hari ini: ${rupiah(tariff.price)} / orang · ${tariff.label}`}
                  </p>
                  {localEntry.error && <p role="alert" className="mt-2 text-xs text-red-700">{localEntry.error}</p>}
                  {localEntry.notice && <p role="status" className="mt-2 text-xs text-[#526b56]">{localEntry.notice}</p>}
                  {localEntry.pending && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                      Ada transaksi {localEntry.pending.quantity} tiket yang belum dikonfirmasi.
                      <button type="button" disabled={!localEntry.connected || localEntry.saving || localEntry.username !== localEntry.pending.username}
                        onClick={() => void retryLocalSale()} className="mt-2 block rounded-lg bg-[#526b56] px-3 py-2 font-bold text-white disabled:opacity-50">
                        Konfirmasi ulang ID yang sama
                      </button>
                    </div>
                  )}
                  {visitors === null && <p className="mt-3 text-xs text-[#526b56]">Kapasitas awal belum disetel atau server lokal tidak terhubung.</p>}
                  <div className="mt-6">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#303a32]">
                      Kategori Tiket
                    </label>
                    <div className="mt-2 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
                      {tickets
                        .filter((ticket) => ticket.active)
                        .map((ticket) => (
                          <button
                            key={ticket.id}
                            disabled={tariff.price === null}
                            onClick={() => setSelectedTicketId(ticket.id)}
                            className={`rounded-xl border p-4 text-left ${selectedTicketId === ticket.id ? 'border-[#879b83] bg-[#e9e5d8]' : 'border-[#e9e5d8] bg-white'}`}
                          >
                            <p className="text-[9px] font-bold text-[#526b56]">{ticket.id}</p>
                            <p className="mt-1 font-display text-sm font-bold">{ticket.name}</p>
                            <p className="mt-2 text-xs font-bold text-[#526b56]">
                              {tariff.price === null ? 'Tidak tersedia' : rupiah(ticket.price)}
                            </p>
                          </button>
                        ))}
                    </div>
                  </div>
                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#303a32]">
                        Jumlah Beli
                      </label>
                      <div className="input-3d mt-2 flex items-center justify-between rounded-xl p-1">
                        <button
                          onClick={() => setQuantity(Math.max(1, quantity - 1))}
                          className="grid h-9 w-9 place-items-center rounded-lg bg-white"
                          aria-label="Kurangi jumlah"
                        >
                          <Icon name="minus" size={15} />
                        </button>
                        <span className="font-display text-lg font-bold">{quantity}</span>
                        <button
                          onClick={() => setQuantity(Math.min(remaining || 1, quantity + 1))}
                          className="grid h-9 w-9 place-items-center rounded-lg bg-white"
                          aria-label="Tambah jumlah"
                        >
                          <Icon name="plus" size={15} />
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#303a32]">
                        Pembayaran
                      </label>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {(['Tunai', 'QRIS'] as const).map((method) => (
                          <button
                            key={method}
                            onClick={() => setPayment(method)}
                            className={`rounded-xl border px-2 py-3 text-xs font-bold ${payment === method ? 'border-[#879b83] bg-[#526b56] text-white' : 'border-[#e9e5d8] bg-white'}`}
                          >
                            {method}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="mt-6 rounded-xl bg-[#526b56] p-5 text-white">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-[#b7c4a8]">
                      Total Bayar
                    </p>
                    <p className="mt-2 font-display text-3xl font-extrabold">{rupiah(total)}</p>
                    <p className="mt-2 text-[10px] text-white/45">
                      {selectedTicket
                        ? `${rupiah(selectedTicket.price)} × ${quantity} tiket`
                        : 'Pilih kategori tiket'}
                    </p>
                  </div>
                  <button
                    disabled={remaining === 0 || tariff.price === null || !localEntry.connected || localEntry.saving || localEntry.pending !== null}
                    onClick={saveTransaction}
                    className="btn-3d-emerald mt-5 w-full rounded-xl px-5 py-4 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {localEntry.saving ? 'Menyimpan...' : 'Simpan Transaksi Lokal'}
                  </button>
                </div>
                <div className="card-3d min-w-0 overflow-hidden rounded-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e9e5d8] p-5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#879b83]">
                        Riwayat transaksi &amp; status sinkronisasi
                      </p>
                      <h2 className="mt-1 font-display font-bold">Data Transaksi</h2>
                    </div>
                    <button
                      onClick={exportCsv}
                      className="btn-3d-light rounded-lg px-4 py-2 text-[10px] font-bold"
                    >
                      Export .CSV
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[820px] text-left text-[10px]">
                      <thead className="bg-[#e9e5d8] text-[#303a32]">
                        <tr>
                          {[
                            'ID Transaksi',
                            'Tanggal',
                            'Waktu',
                            'Tiket',
                            'Kategori',
                            'Harga',
                            'Qty',
                            'Metode',
                            'Total',
                            'Status Sinkronisasi',
                          ].map((head) => (
                            <th
                              key={head}
                              className="border-r border-[#e9e5d8] px-3 py-3 font-bold last:border-r-0"
                            >
                              {head}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {transactions.slice(0, 8).map((transaction, index) => {
                          const { date, time } = splitDisplayTimestamp(transaction.timestamp)
                          const syncMeta = SYNC_STATUS_META[transaction.syncStatus]
                          return (
                            <tr
                              key={transaction.id}
                              className={`${index === 0 && receipt?.id === transaction.id ? 'bg-emerald-50' : 'bg-white'} border-b border-[#e9e5d8]`}
                            >
                              <td className="whitespace-nowrap px-3 py-3 font-bold">
                                {transaction.id}
                                {index === 0 && receipt?.id === transaction.id && (
                                  <span className="ml-2 rounded bg-[#879b83] px-1.5 py-0.5 text-[8px] text-white">
                                    BARU
                                  </span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3">{date}</td>
                              <td className="whitespace-nowrap px-3 py-3">{time}</td>
                              <td className="px-3 py-3">{transaction.ticketId}</td>
                              <td className="px-3 py-3">{transaction.category}</td>
                              <td className="whitespace-nowrap px-3 py-3">
                                {rupiah(transaction.unitPrice)}
                              </td>
                              <td className="px-3 py-3">{transaction.quantity}</td>
                              <td className="px-3 py-3">{transaction.payment}</td>
                              <td className="whitespace-nowrap px-3 py-3 font-bold">
                                {rupiah(transaction.total)}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3">
                                <span
                                  title={transaction.syncError}
                                  className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${syncMeta.className}`}
                                >
                                  {syncMeta.label}
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[#526b56] font-bold text-white">
                          <td colSpan={8} className="px-3 py-3 text-right">
                            TOTAL HARIAN (=SUM)
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">{rupiah(revenue)}</td>
                          <td className="whitespace-nowrap px-3 py-3">
                            {validTransactions.length} TRX
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <p className="border-t border-[#e9e5d8] bg-[#f7f6f0] px-4 py-2 text-[10px] font-medium text-[#526b56] sm:hidden">
                    Geser tabel ke samping untuk melihat seluruh kolom →
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'history' && (
              <div className="card-3d min-w-0 overflow-hidden rounded-2xl">
                <div className="flex flex-col justify-between gap-4 border-b border-[#e9e5d8] p-5 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="font-display text-lg font-bold">Riwayat Transaksi</h2>
                    <p className="mt-1 text-xs text-[#303a32]">
                      {transactions.length} transaksi tersimpan
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      className="input-3d min-w-0 rounded-lg px-3 py-2 text-xs sm:w-56"
                      placeholder="Cari ID, kategori..."
                    />
                    <button
                      onClick={exportCsv}
                      className="btn-3d-light shrink-0 rounded-lg px-4 py-2 text-[10px] font-bold"
                    >
                      Export CSV
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[880px] text-left text-xs">
                    <thead className="bg-[#e9e5d8] text-[10px] uppercase tracking-wider text-[#303a32]">
                      <tr>
                        {[
                          'ID Transaksi',
                          'Waktu',
                          'Kategori',
                          'Qty',
                          'Pembayaran',
                          'Total',
                          'Status',
                          'Sinkronisasi',
                          'Aksi',
                        ].map((head) => (
                          <th key={head} className="px-4 py-3">
                            {head}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTransactions.map((transaction) => {
                        const syncMeta = SYNC_STATUS_META[transaction.syncStatus]
                        return (
                          <tr key={transaction.id} className="border-b border-[#e9e5d8]">
                            <td className="whitespace-nowrap px-4 py-4 font-bold">
                              {transaction.id}
                            </td>
                            <td className="whitespace-nowrap px-4 py-4 text-[#303a32]">
                              {transaction.timestamp}
                            </td>
                            <td className="px-4 py-4">{transaction.category}</td>
                            <td className="px-4 py-4">{transaction.quantity}</td>
                            <td className="px-4 py-4">{transaction.payment}</td>
                            <td className="whitespace-nowrap px-4 py-4 font-bold">
                              {rupiah(transaction.total)}
                            </td>
                            <td className="px-4 py-4">
                              <span
                                className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${transaction.status === 'Valid' ? 'bg-[#e9e5d8] text-[#526b56]' : 'bg-red-50 text-red-700'}`}
                              >
                                {transaction.status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-4">
                              <span
                                title={transaction.syncError}
                                className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${syncMeta.className}`}
                              >
                                {syncMeta.label}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-4">
                              <div className="flex items-center gap-3">
                                {transaction.syncStatus !== 'Synced' && (
                                  <button
                                    disabled={isSyncing || manualOffline}
                                    onClick={() => void retryTransaction(transaction)}
                                    className="text-[10px] font-bold text-[#526b56] underline disabled:opacity-35"
                                  >
                                    Coba Ulang
                                  </button>
                                )}
                                <button
                                  disabled={transaction.status === 'Canceled'}
                                  onClick={() => cancelTransaction(transaction.id)}
                                  className="text-[10px] font-bold text-red-700 disabled:opacity-30"
                                >
                                  Batalkan
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="border-t border-[#e9e5d8] bg-[#f7f6f0] px-4 py-2 text-[10px] font-medium text-[#526b56] sm:hidden">
                  Geser tabel ke samping untuk melihat seluruh kolom →
                </p>
              </div>
            )}

            {activeTab === 'sync' && (
              <div className="space-y-6">
                <div className="grid gap-6 lg:grid-cols-[.82fr_1.18fr]">
                  <div className="dark-banner-3d rounded-2xl p-6 text-white">
                    <div className="flex items-center justify-between gap-3">
                      <Icon
                        name={isOnline ? 'cloud' : 'lock'}
                        size={28}
                        className={
                          manualOffline
                            ? 'text-amber-400'
                            : apiConnected === false
                              ? 'text-red-300'
                              : 'text-[#b7c4a8]'
                        }
                      />
                      <button
                        onClick={() => setManualOffline((value) => !value)}
                        className="rounded-full border border-white/20 px-3 py-1.5 text-[10px] font-bold text-white/90 hover:bg-white/10"
                      >
                        {manualOffline ? 'Aktifkan Sync' : 'Simulasi Offline'}
                      </button>
                    </div>
                    <h2 className="mt-5 font-display text-xl font-bold">
                      {!isAdmin
                        ? 'Autentikasi Pengelola Diperlukan'
                        : manualOffline
                          ? 'Menunggu sinkronisasi (Offline)'
                          : apiConnected === false
                            ? 'Sinkronisasi Google Sheets Gagal'
                            : 'Koneksi Google Sheets Aktif'}
                    </h2>
                    <p className="mt-3 text-xs leading-6 text-white/70">
                      {!isAdmin
                        ? 'Masuk sebagai Pengelola terlebih dahulu untuk mengaktifkan koneksi dan sinkronisasi Google Sheets.'
                        : manualOffline
                          ? 'Mode antre offline aktif. Transaksi disimpan aman secara lokal tanpa hilang.'
                          : apiConnected === false
                            ? connectionError ||
                              'Google Sheets API tidak dapat diakses saat ini. Periksa koneksi internet atau konfigurasi layanan.'
                            : `Terhubung ke tab utama "${sheetHealth.mainTab ?? 'Semua Transaksi'}" dan tab harian otomatis "${sheetHealth.todayTab ?? getJakartaParts(new Date()).dateKey}" (Asia/Jakarta).`}
                    </p>
                    <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                      <button
                        onClick={() => void syncPending()}
                        disabled={manualOffline || isSyncing}
                        className="btn-3d-emerald flex-1 rounded-xl px-5 py-3 text-xs font-bold text-white disabled:opacity-35"
                      >
                        {isSyncing
                          ? 'Menyinkronkan...'
                          : 'Sinkronkan Sekarang'}
                      </button>
                      <button
                        onClick={() => void checkConnection(true)}
                        className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-xs font-bold text-white hover:bg-white/15"
                      >
                        Cek Koneksi
                      </button>
                    </div>
                  </div>
                  <div className="card-3d rounded-2xl p-6">
                    <h2 className="font-display text-lg font-bold">Pipeline Sinkronisasi</h2>
                    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                      {[
                        'Input Kasir',
                        'Validasi ID & Kuota',
                        'Semua Transaksi',
                        'Tab YYYY-MM-DD',
                        'Cek Duplikasi',
                      ].map((step, index) => (
                        <div key={step} className="rounded-xl border border-[#e9e5d8] bg-white p-4">
                          <span className="grid h-7 w-7 place-items-center rounded-full bg-[#526b56] text-[10px] font-bold text-white">
                            {index + 1}
                          </span>
                          <p className="mt-3 text-[10px] font-bold leading-4">{step}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-6 rounded-xl bg-[#e9e5d8] p-4 text-xs text-[#526b56]">
                      <strong>Idempotency &amp; Tab Harian Otomatis:</strong> Setiap transaksi
                      dicatat ke tab <code>Semua Transaksi</code> dan tab tanggal{' '}
                      <code>YYYY-MM-DD</code> zona waktu <code>Asia/Jakarta</code> dengan pengecekan
                      ID transaksi unik untuk mencegah pencatatan ganda saat retry.
                    </div>
                  </div>
                </div>

                {unsyncedTransactions.length > 0 && (
                  <div className="card-3d rounded-2xl p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-bold">
                          Antrean &amp; Kegagalan Sinkronisasi ({unsyncedTransactions.length})
                        </h3>
                        <p className="mt-1 text-xs text-[#526b56]">
                          Transaksi di bawah ini aman tersimpan di perangkat dan siap dikirim ulang
                          tanpa duplikasi.
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 space-y-3">
                      {unsyncedTransactions.map((item) => {
                        const syncMeta = SYNC_STATUS_META[item.syncStatus]
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col justify-between gap-3 rounded-xl border border-[#e9e5d8] bg-white p-4 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-display text-xs font-bold">{item.id}</span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[9px] font-bold ${syncMeta.className}`}
                                >
                                  {syncMeta.label}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-[#303a32]">
                                {item.category} • {item.quantity} tiket • {rupiah(item.total)} •{' '}
                                {item.timestamp}
                              </p>
                              {item.syncError && (
                                <p className="mt-1 text-[11px] font-medium text-red-700">
                                  Alasan: {item.syncError}
                                </p>
                              )}
                            </div>
                            <button
                              disabled={isSyncing || manualOffline}
                              onClick={() => void retryTransaction(item)}
                              className="btn-3d-emerald shrink-0 rounded-lg px-4 py-2 text-[11px] font-bold text-white disabled:opacity-40"
                            >
                              Coba Ulang
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {receipt && (
              <div className="fixed inset-0 z-[70] grid place-items-center bg-[#3f5143]/80 p-4 backdrop-blur-sm sm:p-5">
                <div className="card-3d max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl p-6 sm:p-7">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#e9e5d8] text-[#526b56]">
                    <Icon name="ticket" size={24} />
                  </div>
                  <h2 className="mt-5 text-center font-display text-xl font-bold">
                    Transaksi Berhasil
                  </h2>
                  <p className="mt-1 break-all text-center text-xs text-[#303a32]">{receipt.id}</p>
                  <div className="mt-6 space-y-3 rounded-xl bg-[#f7f6f0] p-5 text-xs">
                    {[
                      ['Waktu (WIB)', receipt.timestamp],
                      ['Kategori', receipt.category],
                      ['Harga × Jumlah', `${rupiah(receipt.unitPrice)} × ${receipt.quantity}`],
                      ['Pembayaran', receipt.payment],
                      ['Total', rupiah(receipt.total)],
                      ['Sisa Kuota', visitors === null ? 'Belum tersedia' : `${Math.max(0, 800 - visitors)} pengunjung`],
                    ].map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-4">
                        <span className="text-[#303a32]">{label}</span>
                        <span className="text-right font-bold">{value}</span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between gap-4 border-t border-[#e9e5d8] pt-3">
                      <span className="text-[#303a32]">Status Sinkronisasi</span>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${SYNC_STATUS_META[receipt.syncStatus].className}`}
                      >
                        {SYNC_STATUS_META[receipt.syncStatus].label}
                      </span>
                    </div>
                    {receipt.syncError && (
                      <p className="rounded-lg bg-red-50 p-2.5 text-[11px] font-medium text-red-700">
                        {receipt.syncError}
                      </p>
                    )}
                  </div>
                  <div className="mt-6 flex flex-col gap-2">
                    {receipt.syncStatus !== 'Synced' && (
                      <button
                        disabled={isSyncing || manualOffline}
                        onClick={() => void retryTransaction(receipt)}
                        className="btn-3d-light w-full rounded-xl px-5 py-3 text-xs font-bold text-[#526b56] disabled:opacity-40"
                      >
                        {isSyncing ? 'Menyinkronkan...' : 'Coba Sinkronkan Ulang'}
                      </button>
                    )}
                    <button
                      onClick={() => setReceipt(null)}
                      className="btn-3d-emerald w-full rounded-xl px-5 py-3 text-xs font-bold text-white"
                    >
                      Transaksi Berikutnya
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function ServicePage({
  go,
  faq,
  setFaq,
}: {
  go: (page: Page) => void
  faq: number | null
  setFaq: (value: number | null) => void
}) {
  const faqs = [
    [
      'Apakah air kolam menggunakan kaporit?',
      'Tidak. Kolam Sgodean menggunakan aliran mata air pegunungan alami yang terus berganti.',
    ],
    [
      'Apakah tersedia area untuk rombongan?',
      'Tersedia gazebo dan area berkumpul. Untuk rombongan lebih dari 20 orang, silakan reservasi.',
    ],
    [
      'Bolehkah membawa makanan dari luar?',
      'Boleh, selama pengunjung menjaga kebersihan dan tidak menggunakan wadah kaca.',
    ],
    [
      'Apakah buka saat hujan?',
      'Kami tetap buka saat hujan ringan. Operasional dapat dihentikan sementara jika cuaca ekstrem.',
    ],
  ]
  return (
    <SubPageShell go={go} badge="Pusat Bantuan & Reservasi" title="Customer Service Sgodean">
      <div className="grid gap-7 lg:grid-cols-2">
        <div>
          <h2 className="mb-4 font-display text-xl font-bold">Pertanyaan Umum</h2>
          <div className="space-y-3">
            {faqs.map(([q, a], index) => (
              <button
                key={q}
                onClick={() => setFaq(faq === index ? null : index)}
                className="card-3d w-full rounded-xl p-5 text-left"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-bold">{q}</span>
                  <Icon
                    name="chevron"
                    size={16}
                    className={`shrink-0 transition ${faq === index ? 'rotate-90' : ''}`}
                  />
                </div>
                {faq === index && (
                  <p className="mt-4 border-t border-[#e9e5d8] pt-4 text-xs leading-6 text-[#303a32]">
                    {a}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>
        <div className="card-3d rounded-2xl p-6">
          <h2 className="font-display text-xl font-bold">Reservasi Rombongan</h2>
          <p className="mt-2 text-xs text-[#303a32]">
            Isi data untuk menghubungi admin melalui WhatsApp. Reservasi berlaku setelah mendapat konfirmasi.
          </p>
          <form className="mt-5 space-y-4" onSubmit={event => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            const get = (key: string) => String(data.get(key) || '').trim()
            const name = get('name'), phone = get('phone')
            if (!name || !phone) return
            const message = [
              'Halo Wisata Sgodean, saya ingin mengajukan reservasi rombongan.',
              'Nama penanggung jawab: ' + name,
              'Nomor WhatsApp: ' + phone,
              'Tanggal kunjungan: ' + get('date'),
              'Jumlah orang: ' + get('quantity'),
              'Catatan: ' + (get('notes') || '-'),
            ].join('\n')
            window.location.assign(whatsappMessage(message))
          }}>
            <label className="block text-xs font-bold">Nama penanggung jawab
              <input name="name" required maxLength={100}
                className="input-3d mt-2 w-full rounded-xl px-4 py-3 text-sm"
                placeholder="Nama penanggung jawab" />
            </label>
            <label className="block text-xs font-bold">Nomor WhatsApp
              <input name="phone" type="tel" inputMode="tel" required maxLength={25}
                className="input-3d mt-2 w-full rounded-xl px-4 py-3 text-sm"
                placeholder="Nomor WhatsApp" />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-bold">Tanggal kunjungan
                <input name="date" type="date" required className="input-3d mt-2 w-full rounded-xl px-3 py-3 text-xs" />
              </label>
              <label className="block text-xs font-bold">Jumlah orang
                <input name="quantity" type="number" min={1} step={1} required
                  className="input-3d mt-2 w-full rounded-xl px-3 py-3 text-xs" placeholder="Jumlah orang" />
              </label>
            </div>
            <label className="block text-xs font-bold">Catatan (opsional)
              <textarea name="notes" maxLength={500}
                className="input-3d mt-2 min-h-24 w-full rounded-xl px-4 py-3 text-sm"
                placeholder="Catatan kunjungan" />
            </label>
            <button type="submit"
              className="btn-3d-emerald w-full rounded-xl px-5 py-3 text-xs font-bold text-white">
              Lanjutkan Reservasi via WhatsApp
            </button>
            <p className="text-[10px] leading-5 text-[#526b56]">Data akan menjadi draf pesan WhatsApp. Periksa dan tekan Kirim di WhatsApp.</p>
          </form>
        </div>
      </div>
      <section className="card-3d mt-7 rounded-2xl p-6 sm:p-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-bold">Kontak Resmi {sgodeanContact.admin}</h2>
            <p className="mt-2 flex items-center gap-2 text-xs text-[#526b56]"><Icon name="clock" size={15} /> Jam pelayanan admin: {sgodeanContact.hours}</p>
          </div>
          <a href={whatsappMessage('Halo Wisata Sgodean, saya ingin bertanya mengenai kunjungan.')} target="_blank" rel="noopener noreferrer"
            className="btn-3d-emerald inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-bold text-white">
            <Icon name="message" size={16} /> Hubungi Admin
          </a>
        </div>
        <ContactLinks />
      </section>
    </SubPageShell>
  )
}

function SubPageShell({
  go,
  badge,
  title,
  children,
}: {
  go: (page: Page) => void
  badge: string
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="min-h-[calc(100vh-105px)] px-5 py-10 md:px-10 lg:px-20">
      <div className="mx-auto max-w-[1100px]">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <button
            onClick={() => go('portal')}
            className="btn-3d-light rounded-full px-4 py-2.5 text-xs font-bold"
          >
            ← Kembali ke Portal Layanan
          </button>
          <span className="soft-badge">{badge}</span>
        </div>
        <div className="mb-8">
          <h1 className="section-heading">{title}</h1>
          <p className="mt-2 text-sm text-[#303a32]">
            Data terintegrasi Sgodean Springs • diperbarui secara real-time
          </p>
        </div>
        {children}
      </div>
    </section>
  )
}

function PageTop({ go, badge }: { go: (page: Page) => void; badge: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <button
        onClick={() => go('home')}
        className="btn-3d-light rounded-full px-4 py-2.5 text-xs font-bold"
      >
        ← Kembali ke Beranda
      </button>
      <span className="soft-badge">{badge}</span>
    </div>
  )
}

function MetricCard({
  label,
  value,
  sub,
  icon,
  accent = false,
}: {
  label: string
  value: string
  sub: string
  icon: IconName
  accent?: boolean
}) {
  return (
    <div className={`card-3d rounded-2xl p-6 ${accent ? 'bg-dark-card text-white' : ''}`}>
      <div className="flex items-center justify-between">
        <p
          className={`text-[10px] font-bold uppercase tracking-wider ${accent ? 'text-[#b7c4a8]' : 'text-[#303a32]'}`}
        >
          {label}
        </p>
        <Icon name={icon} size={18} className="text-[#879b83]" />
      </div>
      <p className="mt-5 font-display text-3xl font-extrabold">{value}</p>
      <p className={`mt-1 text-xs ${accent ? 'text-white/45' : 'text-[#526b56]'}`}>{sub}</p>
    </div>
  )
}

export default App
