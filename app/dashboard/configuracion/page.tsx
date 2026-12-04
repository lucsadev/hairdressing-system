'use client'

import { Box, Title, Card, Stack, Switch, Text } from '@mantine/core'
import { useAuthStore } from '@/store/authStore'
import { useSettingsStore, type TurnosSettings } from '@/store/settingsStore'

interface SettingCardConfig {
  id: string
  title: string
  // Cards with adminOnly: true are only visible to ADMIN users
  adminOnly?: boolean
  settings: Array<{
    key: keyof TurnosSettings
    label: string
    description: string
  }>
}

const settingCards: SettingCardConfig[] = [
  {
    id: 'turnos',
    title: 'Turnos',
    settings: [
      {
        key: 'dragEnabled',
        label: 'Mover turnos con drag and drop',
        description: 'Permite arrastrar los turnos a otra hora o staff',
      },
      {
        key: 'resizeEnabled',
        label: 'Redimensionar turnos con drag and drop',
        description: 'Permite cambiar la duración de turnos y horarios bloqueados desde los bordes',
      },
      {
        key: 'allowPast',
        label: 'Permitir crear turnos en horarios pasados',
        description: 'Permite agendar turnos en horas o fechas ya transcurridas',
      },
    ],
  },
]

export default function ConfiguracionPage() {
  const { user } = useAuthStore()
  const { turnos, setTurnosSetting } = useSettingsStore()

  const visibleCards = settingCards.filter(
    (card) => !card.adminOnly || user?.role === 'ADMIN'
  )

  return (
    <Box p="md">
      <Title order={2} mb="md">Configuración</Title>
      <Stack gap="md">
        {visibleCards.map((card) => (
          <Card key={card.id} shadow="sm" padding="lg" radius="md" withBorder>
            <Text fw={700} size="lg" mb="md">{card.title}</Text>
            <Stack gap="sm">
              {card.settings.map((setting) => (
                <Switch
                  key={setting.key}
                  checked={turnos[setting.key]}
                  onChange={(event) =>
                    setTurnosSetting(setting.key, event.currentTarget.checked)
                  }
                  label={setting.label}
                  description={setting.description}
                />
              ))}
            </Stack>
          </Card>
        ))}
      </Stack>
    </Box>
  )
}
