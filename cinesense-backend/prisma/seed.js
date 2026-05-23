// prisma/seed.js
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Seeding database...')

  // Create demo user
  const passwordHash = await bcrypt.hash('demo1234', 12)
  const user = await prisma.user.upsert({
    where: { email: 'demo@cinesense.app' },
    update: {},
    create: {
      email: 'demo@cinesense.app',
      firstName: 'Demo',
      lastName: 'Kullanıcı',
      passwordHash,
      emailVerified: true,
    },
  })

  console.log(`✅ Demo user: ${user.email}`)
  console.log('🎬 Seed complete!')
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
