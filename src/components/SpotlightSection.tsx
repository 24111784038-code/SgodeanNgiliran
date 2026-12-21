'use client'

import Image from 'next/image'

const destinations = [
  {
    title: 'Kebun Kopi Ngiliran',
    category: 'Potensi alam & kopi lokal',
    image: '/assets/spotlight/kebun-kopi-ngiliran.webp',
    alt: 'Tanaman kopi di kebun dan kemasan kopi Arabika Gayo Ngiliran',
    imagePosition: '50% 50%',
    description: 'Kenali potensi kopi Desa Ngiliran melalui bentang kebun yang hijau dan produk kopi lokal. Sebelum berkunjung ke kebun, pastikan aksesnya kepada pengelola.',
    location: 'Ngiliran, Panekan, Magetan',
    mapUrl: 'https://www.google.com/maps/search/?api=1&query=Kebun%20Kopi%20Ngiliran%20Panekan%20Magetan',
    mapLabel: 'Cari lokasi di Google Maps',
  },
  {
    title: 'Pasar Selo Aji',
    category: 'Pasar desa & produk lokal',
    image: '/assets/spotlight/pasar-selo-aji.webp',
    alt: 'Tampak depan Pasar Selo Aji Desa Ngiliran',
    imagePosition: '50% 48%',
    description: 'Singgah di pasar desa untuk mengenal kehidupan masyarakat Ngiliran. Jelajahi pilihan bahan pangan, sayuran, dan kebutuhan sehari-hari sambil mendukung ekonomi lokal.',
    location: 'Ngiliran, Panekan, Magetan',
    mapUrl: 'https://www.google.com/maps/dir/?api=1&destination=Pasar%20Selo%20Aji%20Ngiliran%20Panekan%20Magetan&destination_place_id=ChIJN8dfzKGNeS4RjFah7Xdy_AE',
    mapLabel: 'Petunjuk arah Google Maps',
  },
] as const

export default function SpotlightSection({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? 'h1' : 'h2'
  return (
    <section
      aria-labelledby="spotlight-heading"
      className={`bg-[#f7f6f0] px-5 sm:px-8 lg:px-14 ${standalone ? 'min-h-[calc(100svh-116px)] py-12 lg:py-20' : 'py-20 lg:py-28'}`}
    >
      <div className="mx-auto max-w-[1400px]">
        <div className="mb-10 grid gap-5 lg:grid-cols-[1.15fr_.85fr] lg:items-end lg:gap-16">
          <div>
            <Heading id="spotlight-heading" className="font-display text-[32px] font-semibold leading-[1.06] tracking-[-0.04em] text-[#3f5143] sm:text-5xl lg:text-6xl">
              Jelajahi Ngiliran.
            </Heading>
            <p className="mt-3 text-sm font-semibold text-[#526b56]">Wisata dan potensi lokal</p>
          </div>
          <p className="max-w-xl text-sm leading-7 text-[#303a32] sm:text-base">
            Lengkapi kunjungan ke Sgodean dengan mengenal kebun kopi dan pasar desa. Temukan sisi lain Ngiliran sekaligus dukung usaha masyarakat setempat.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:gap-8">
          {destinations.map((destination) => (
            <article
              key={destination.title}
              className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#dce0d5] bg-white shadow-[0_8px_30px_rgba(63,81,67,.07)]"
            >
              <div className="relative aspect-[4/3] overflow-hidden bg-[#e9e5d8] sm:aspect-[16/10]">
                <Image
                  src={destination.image}
                  alt={destination.alt}
                  fill
                  unoptimized
                  sizes="(min-width: 1024px) 45vw, (min-width: 768px) 50vw, 100vw"
                  className="object-cover transition duration-500 motion-reduce:transition-none motion-safe:group-hover:scale-[1.025]"
                  style={{ objectPosition: destination.imagePosition }}
                />
              </div>
              <div className="flex flex-1 flex-col p-5 sm:p-7">
                <p className="text-xs font-semibold text-[#526b56]">{destination.category}</p>
                <h3 className="mt-2 font-display text-2xl font-semibold leading-tight text-[#303a32] sm:text-3xl">
                  {destination.title}
                </h3>
                <p className="mt-3 text-sm leading-7 text-[#303a32]">{destination.description}</p>
                <div className="mt-auto pt-6">
                  <p className="mb-4 border-t border-[#e9e5d8] pt-4 text-xs font-medium text-[#526b56]">
                    {destination.location}
                  </p>
                  <a
                    href={destination.mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${destination.mapLabel}: ${destination.title} (buka tab baru)`}
                    className="inline-flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-[#526b56] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#3f5143] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#526b56] sm:w-auto"
                  >
                    <span>{destination.mapLabel}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
