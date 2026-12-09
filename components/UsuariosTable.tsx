'use client'

import { useEffect, useState } from 'react'
import { Box, Table, Button, Group, Title, Text, ActionIcon, Modal, Stack, TextInput, SegmentedControl } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useMediaQuery } from '@mantine/hooks'
import { useDisclosure } from '@mantine/hooks'
import { database, auth, getSessionToken, setSessionToken } from '@/lib/supabase'
import { client } from '@/lib/client'
import { IconPlus } from '@tabler/icons-react'

interface Profile {
  id: string
  email: string
  full_name: string | null
  phone: string | null
  role: 'ADMIN' | 'USER'
}

export function UsuariosTable() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const isMobile = useMediaQuery('(max-width: 500px)')
  const [isClient, setIsClient] = useState(false)
  
  useEffect(() => {
    setIsClient(true)
  }, [])
  
  const [form, setForm] = useState({
    nombre: '',
    telefono: '',
    email: '',
    password: '',
    role: 'USER' as 'ADMIN' | 'USER'
  })

  const fetchProfiles = async () => {
    setLoading(true)
    try {
      const { data, error } = await database
        .from('profiles')
        .select('id, email, full_name, phone, role')
        .order('email')
      
      if (!error && data) {
        setProfiles(data)
      }
    } catch (err) {
      console.error('Error fetching profiles:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchProfiles()
  }, [])

  const handleOpenNew = () => {
    setForm({ nombre: '', telefono: '', email: '', password: '', role: 'USER' })
    openModal()
  }

  const handleSave = async () => {
    if (!form.email || !form.password) return

    // Capture the admin's session BEFORE signUp: with Confirm-email OFF the
    // shared client adopts the new user's session, hijacking the admin's.
    const { data: prev } = await client.auth.getSession()
    let signUpHadSession = false

    // Restore the admin's session on the shared client and the module token/cookie.
    const restoreAdminSession = async () => {
      if (prev.session) {
        try {
          await client.auth.setSession(prev.session)
          setSessionToken(prev.session.access_token, prev.session.refresh_token)
        } catch (err) {
          console.error('Failed to restore admin session:', err)
        }
      } else if (signUpHadSession) {
        // No previous session to restore — clear the new user's hijacked session.
        try { await client.auth.signOut({ scope: 'local' }) } catch { /* nothing to clear */ }
      }
    }

    try {
      // Step 1: Create user in Auth
      const { data: authData, error: authError } = await auth.signUp({
        email: form.email,
        password: form.password
      })
      signUpHadSession = !!authData?.accessToken
      // Restore immediately so the profile insert below runs as the admin
      // (RLS profiles_insert_admin requires the ADMIN's token).
      await restoreAdminSession()

      if (authError) {
        console.error('Error creating auth user:', authError)
        notifications.show({ color: 'red', title: 'Error', message: authError.message })
        return
      }

      if (!authData?.user) {
        console.error('Error creating auth user: no user returned')
        notifications.show({ color: 'red', title: 'Error', message: 'No se pudo crear el usuario' })
        return
      }

      // Step 2: Insert profile with auth user id
      const { error: profileError } = await database
        .from('profiles')
        .insert([{
          id: authData.user.id,
          email: form.email,
          full_name: form.nombre || null,
          phone: form.telefono || null,
          role: form.role
        }])

      if (profileError) {
        console.error('Error creating profile:', profileError)
        notifications.show({ color: 'red', title: 'Error', message: profileError.message })
        return
      }

      closeModal()
      if (authData.accessToken) {
        notifications.show({ color: 'green', title: 'Éxito', message: 'Usuario creado correctamente' })
      } else {
        // Email confirmation is ON: the user exists but cannot sign in yet.
        notifications.show({ color: 'yellow', title: 'Aviso', message: 'Usuario creado. Debe confirmar su email antes de poder iniciar sesión.' })
      }
      fetchProfiles()
    } catch (err: any) {
      console.error('Error saving:', err)
      notifications.show({ color: 'red', title: 'Error', message: err.message })
    } finally {
      // Both success and error paths end as the admin, never as the new user.
      await restoreAdminSession()
    }
  }

  const handleDeleteClick = (id: string) => {
    setDeleteConfirmId(id)
  }

  const handleDeleteConfirm = async () => {
    if (!deleteConfirmId) return
    const id = deleteConfirmId
    setDeleteConfirmId(null)
    
    try {
      // Step 1: Delete the auth user via the Next.js API route (ADMIN-checked)
      const token = getSessionToken()
      if (!token) {
        notifications.show({ color: 'red', title: 'Error', message: 'Sesión inválida, volvé a iniciar sesión' })
        return
      }

      const fnResponse = await fetch('/api/delete-auth-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ userId: id })
      })

      if (!fnResponse.ok) {
        const fnError = await fnResponse.json()
        console.error('Error deleting auth user:', fnError)
        notifications.show({ color: 'red', title: 'Error', message: `No se pudo eliminar el usuario de autenticación: ${fnError.error || 'Error desconocido'}` })
        return
      }
      
      // Step 2: Delete from profiles table
      const { error: delError } = await database
        .from('profiles')
        .delete()
        .eq('id', id)

      if (delError) {
        console.error('Error deleting profile row:', delError)
        notifications.show({ color: 'red', title: 'Error', message: `Usuario eliminado, pero no se pudo eliminar el perfil: ${delError.message}` })
        return
      }

      notifications.show({ color: 'green', title: 'Éxito', message: 'Usuario eliminado correctamente' })
      fetchProfiles()
    } catch (err) {
      console.error('Error deleting profile:', err)
      notifications.show({ color: 'red', title: 'Error', message: 'No se pudo eliminar el usuario' })
    }
  }

  return (
    <Box p="md">
      <Group justify="space-between" mb="md" align="center">
        <Title order={2} style={isClient && isMobile ? { flex: 1, textAlign: 'center' } : {}}>Usuarios</Title>
        <ActionIcon
                variant="filled"
                color="cyan"
                size="lg"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenNew();
                }}
                title="Agregar cliente nuevo"
                style={{ opacity: 0.5}}
              >
                <IconPlus size={16} />
              </ActionIcon>
      </Group>

      <Table striped highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Email</Table.Th>
            <Table.Th>Nombre</Table.Th>
            {!isClient || !isMobile ? <Table.Th>Teléfono</Table.Th> : null}
            <Table.Th>Rol</Table.Th>
            <Table.Th>Acciones</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {profiles.map(profile => (
            <Table.Tr key={profile.id}>
              <Table.Td>{profile.email}</Table.Td>
              <Table.Td>{profile.full_name || '-'}</Table.Td>
              {!isClient || !isMobile ? <Table.Td>{profile.phone || '-'}</Table.Td> : null}
              <Table.Td>
                <Text size="sm" c={profile.role === 'ADMIN' ? 'red' : 'blue'} fw={500}>
                  {profile.role}
                </Text>
              </Table.Td>
              <Table.Td>
                <Group gap="xs">
                  <ActionIcon variant="subtle" color="red" onClick={() => handleDeleteClick(profile.id)}>
                    🗑️
                  </ActionIcon>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>

      <Modal opened={modalOpened} onClose={closeModal} title="Nuevo Usuario" zIndex={1100}>
        <Stack>
          <TextInput
            label="Nombre"
            value={form.nombre}
            onChange={(e) => setForm(prev => ({ ...prev, nombre: e.target.value }))}
          />
          <TextInput
            label="Teléfono"
            value={form.telefono}
            onChange={(e) => setForm(prev => ({ ...prev, telefono: e.target.value }))}
          />
          <TextInput
            label="Email"
            required
            type="email"
            value={form.email}
            onChange={(e) => setForm(prev => ({ ...prev, email: e.target.value }))}
          />
          <TextInput
            label="Contraseña"
            required
            type="password"
            value={form.password}
            onChange={(e) => setForm(prev => ({ ...prev, password: e.target.value }))}
          />
          <Box>
            <Text size="sm" fw={500} mb={4}>Rol</Text>
            <SegmentedControl
              data={[
                { label: 'Usuario', value: 'USER' },
                { label: 'Administrador', value: 'ADMIN' }
              ]}
              value={form.role}
              onChange={(value) => setForm(prev => ({ ...prev, role: (value as 'ADMIN' | 'USER') }))}
              fullWidth
            />
          </Box>
          <Group grow>
            <Button variant="outline" style={{ opacity: 0.5 }} onClick={closeModal}>
              Cancelar
            </Button>
            <Button style={{ opacity: 0.5 }} onClick={handleSave}>
              Crear
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal opened={!!deleteConfirmId} onClose={() => setDeleteConfirmId(null)} title="Confirmar eliminación" zIndex={1100}>
        <Text size="sm" mb="md">¿Estás seguro de que querés eliminar este usuario?</Text>
        <Group justify="flex-end">
          <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>Cancelar</Button>
          <Button color="red" onClick={handleDeleteConfirm}>Eliminar</Button>
        </Group>
      </Modal>
    </Box>
  )
}