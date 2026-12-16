import React from 'react';
import { Zap, Clock, Shield, Users, Trophy, Smartphone } from 'lucide-react';

const Features = () => {
  const features = [
    {
      icon: <Trophy className="w-12 h-12" />,
      title: 'Premium Facilities',
      description: 'FIFA-standard synthetic turf and professional cricket nets with top-quality equipment'
    },
    {
      icon: <Zap className="w-12 h-12" />,
      title: '24/7 Floodlights',
      description: 'Professional LED floodlights ensuring crystal-clear visibility day and night'
    },
    {
      icon: <Clock className="w-12 h-12" />,
      title: 'Always Open',
      description: 'Open 24/7, 365 days a year. Book your slot anytime, anywhere'
    },
    {
      icon: <Shield className="w-12 h-12" />,
      title: 'Safe & Secure',
      description: 'CCTV surveillance, secure parking, and professional changing rooms with lockers'
    },
    {
      icon: <Users className="w-12 h-12" />,
      title: 'Community',
      description: 'Join 500+ teams and players who trust Apex Sports Arena'
    },
    {
      icon: <Smartphone className="w-12 h-12" />,
      title: 'Easy Booking',
      description: 'Instant online booking with WhatsApp confirmation and flexible payment options'
    }
  ];

  return (
    <section id="features" className="py-20 md:py-32 bg-black relative">
      <div className="absolute inset-0 opacity-5" style={{
        backgroundImage: 'radial-gradient(circle, #9EFF00 1px, transparent 1px)',
        backgroundSize: '30px 30px'
      }}></div>

      <div className="container mx-auto px-4 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="text-center mb-16">
          <div className="inline-block px-4 py-2 rounded-full border border-[#9EFF00]/30 bg-[#9EFF00]/10 mb-4">
            <span className="text-sm font-bold text-[#9EFF00] tracking-widest" style={{ fontFamily: 'Orbitron, sans-serif' }}>
              WHY CHOOSE US
            </span>
          </div>
          <h2 className="text-4xl md:text-6xl font-black mb-4" style={{ fontFamily: 'Orbitron, sans-serif' }}>
            WORLD-CLASS
            <span className="block text-[#9EFF00] neon-glow">FACILITIES</span>
          </h2>
          <p className="text-gray-400 text-lg max-w-2xl mx-auto">
            Every detail designed for champions. Experience the difference at Chennai's premier sports arena.
          </p>
        </div>

        {/* Features Grid */}
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
          {features.map((feature, index) => (
            <div
              key={index}
              className="feature-card group cursor-pointer"
              style={{ animationDelay: `${index * 0.1}s` }}
            >
              <div className="text-[#9EFF00] mb-4 transform group-hover:scale-110 transition-transform duration-300">
                {feature.icon}
              </div>
              <h3 className="text-2xl font-bold mb-3 text-white" style={{ fontFamily: 'Orbitron, sans-serif' }}>
                {feature.title}
              </h3>
              <p className="text-gray-400 leading-relaxed">
                {feature.description}
              </p>
            </div>
          ))}
        </div>

        {/* About Section */}
        <div className="mt-20 md:mt-32">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <div>
              <div className="inline-block px-4 py-2 rounded-full border border-[#9EFF00]/30 bg-[#9EFF00]/10 mb-6">
                <span className="text-sm font-bold text-[#9EFF00] tracking-widest" style={{ fontFamily: 'Orbitron, sans-serif' }}>
                  ABOUT US
                </span>
              </div>
              <h2 className="text-4xl md:text-5xl font-black mb-6" style={{ fontFamily: 'Orbitron, sans-serif' }}>
                PLAY LIKE A
                <span className="block text-[#9EFF00] neon-glow">CHAMPION</span>
              </h2>
              <p className="text-gray-300 text-lg mb-6 leading-relaxed">
                Apex Sports Arena is Chennai's premier multi-sport destination featuring championship-grade facilities for football and cricket enthusiasts.
              </p>
              <p className="text-gray-400 mb-8 leading-relaxed">
                With FIFA-standard synthetic turf, professional cricket nets, pro-level floodlights, and all the facilities you need to play your best game. Whether it's a 2AM kickaround or a sunrise practice session, we've got your game ready.
              </p>
              <div className="grid grid-cols-3 gap-4">
                <div className="text-center p-4 bg-[#9EFF00]/10 rounded-lg border border-[#9EFF00]/30">
                  <div className="text-3xl font-black text-[#9EFF00]" style={{ fontFamily: 'Orbitron, sans-serif' }}>500+</div>
                  <div className="text-sm text-gray-400 mt-1">Happy Teams</div>
                </div>
                <div className="text-center p-4 bg-[#9EFF00]/10 rounded-lg border border-[#9EFF00]/30">
                  <div className="text-3xl font-black text-[#9EFF00]" style={{ fontFamily: 'Orbitron, sans-serif' }}>24/7</div>
                  <div className="text-sm text-gray-400 mt-1">Always Open</div>
                </div>
                <div className="text-center p-4 bg-[#9EFF00]/10 rounded-lg border border-[#9EFF00]/30">
                  <div className="text-3xl font-black text-[#9EFF00]" style={{ fontFamily: 'Orbitron, sans-serif' }}>4</div>
                  <div className="text-sm text-gray-400 mt-1">Facilities</div>
                </div>
              </div>
            </div>
            <div className="relative">
              <div className="aspect-square rounded-2xl overflow-hidden neon-border">
                <img
                  src="/apex-arena-interior.webp"
                  alt="Apex Sports Arena indoor artificial turf pitch"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover object-[50%_56%]"
                />
              </div>
              <div className="absolute -bottom-6 -right-6 w-48 h-48 bg-[#9EFF00]/20 rounded-full blur-3xl"></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Features;