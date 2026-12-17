import { stamp } from '../types'
import { router, useForm, usePage } from '@inertiajs/react'
import { useState } from 'react'
import { Building2, Copy, History, MailPlus, Pencil, Plus, ShieldCheck, UsersRound } from 'lucide-react'
import { ShopHead } from '../components/ShopHead'
import { FormFeedback } from '../components/ui/FormFeedback'
import { Badge } from '../components/ui/Primitives'
import type { Shared } from '../types'

type Branch = {
    id: number
    name: string
    code: string
    address: string | null
    phone: string | null
    hours: string | null
    manager_id: number | null
    pickup: boolean
    active: boolean
}
type Role = {
    id: number
    name: string
    description: string | null
    permissions: string[]
    editable: boolean
    archivable: boolean
    assignable: boolean
}
type Employee = {
    id: number
    name: string
    email: string
    phone: string | null
    suspended_at: string | null
    assigned: number[]
    actions: string[]
}
type Grant = { branch_id: number; role_id: number }
type AccessProps = {
    team: Employee[]
    roles: Role[]
    branches: Branch[]
    offers: { id: number; name: string; permissions: string[] }[]
    invites: { id: number; name: string; email: string; expires_at: string; canResend: boolean }[]
    history: {
        id: number
        action: string
        subject: string
        created_at: string
        actor_id: number | null
        prior: string
        changes: string
    }[]
}

function useAccess() {
    const { workspace } = usePage<Shared>().props
    const branch_id = workspace!.branch_id!
    const permissions = workspace!.permissions.filter((key) => key !== 'payments.manage')
    const [changing, setChanging] = useState(false)
    const can = (key: string) => permissions.includes(key)
    function change(
        path: string,
        data: Record<string, string | boolean | number> = {},
        confirmation?: string,
    ) {
        if (changing || (confirmation && !window.confirm(confirmation))) return
        setChanging(true)
        router.post(
            '/admin/access/' + path,
            { ...data, branch_id },
            {
                preserveScroll: true,
                onFinish: () => setChanging(false),
            },
        )
    }
    return { branch_id, permissions, can, change, changing }
}

function PermissionList({ items }: { items: string[] }) {
    const grouped = new Map<string, string[]>()
    for (const key of items) {
        const [module, action] = key.split('.')
        grouped.set(module, [...(grouped.get(module) ?? []), action.replaceAll('_', ' ')])
    }
    return (
        <div className="grid-fields small" style={{ alignItems: 'start' }}>
            {Array.from(grouped, ([module, actions]) => (
                <p key={module}>
                    <strong>{module[0].toUpperCase() + module.slice(1)}</strong> · {actions.join(', ')}
                </p>
            ))}
        </div>
    )
}

function Invite({ offers, roles }: Pick<AccessProps, 'offers' | 'roles'>) {
    const { branch_id } = useAccess()
    const form = useForm({ branch_id, name: '', email: '', phone: '', grants: [] as Grant[] })
    const { data, setData } = form
    return (
        <details className="panel">
            <summary>
                <MailPlus size={17} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />{' '}
                Invite a staff member
            </summary>
            <form
                className="stack"
                onSubmit={(e) => {
                    e.preventDefault()
                    if (form.processing) return
                    form.post('/admin/access/invitations', {
                        preserveScroll: true,
                        onSuccess: () => form.reset(),
                    })
                }}
            >
                <div className="grid-fields">
                    <label>
                        Full name
                        <input
                            name="name"
                            autoComplete="off"
                            required
                            maxLength={100}
                            value={data.name}
                            onChange={(e) => setData('name', e.target.value)}
                        />
                    </label>
                    <label>
                        Email address
                        <input
                            name="email"
                            type="email"
                            autoComplete="off"
                            required
                            maxLength={254}
                            value={data.email}
                            onChange={(e) => setData('email', e.target.value)}
                        />
                    </label>
                    <label>
                        Phone
                        <input
                            name="phone"
                            type="tel"
                            autoComplete="off"
                            required
                            maxLength={32}
                            value={data.phone}
                            onChange={(e) => setData('phone', e.target.value)}
                        />
                    </label>
                </div>
                <p>
                    Select at least one role for the active branch. You can also add roles at other locations.
                </p>
                {offers.map((branch) => {
                    const eligible = roles.filter((role) =>
                        role.permissions.every((p) => branch.permissions.includes(p)),
                    )
                    const selected = eligible.filter((role) =>
                        data.grants.some((g) => g.branch_id === branch.id && g.role_id === role.id),
                    )
                    const effective = [...new Set(selected.flatMap((role) => role.permissions))].sort()
                    return (
                        <fieldset key={branch.id} className="stack">
                            <legend>
                                {branch.name}
                                {branch.id === branch_id ? ' · active branch' : ''}
                            </legend>
                            <div className="actions">
                                {eligible.map((role) => (
                                    <label key={role.id}>
                                        <input
                                            type="checkbox"
                                            checked={selected.includes(role)}
                                            onChange={(e) => {
                                                setData(
                                                    'grants',
                                                    e.target.checked
                                                        ? [
                                                              ...data.grants,
                                                              { branch_id: branch.id, role_id: role.id },
                                                          ]
                                                        : data.grants.filter(
                                                              (g) =>
                                                                  g.branch_id !== branch.id ||
                                                                  g.role_id !== role.id,
                                                          ),
                                                )
                                            }}
                                        />
                                        {role.name}
                                    </label>
                                ))}
                                {!eligible.length && <p>No roles available within your permissions.</p>}
                            </div>
                            {!!effective.length && (
                                <div className="stack">
                                    <strong>Resulting access</strong>
                                    <PermissionList items={effective} />
                                </div>
                            )}
                        </fieldset>
                    )
                })}
                <FormFeedback busy={form.processing} errors={form.errors} pending="Sending invitation…" />
                <div className="actions">
                    <button
                        className="btn"
                        disabled={form.processing || !data.grants.some((g) => g.branch_id === branch_id)}
                    >
                        Send invitation
                    </button>
                    <small>The single-use link expires in 24 hours.</small>
                </div>
            </form>
        </details>
    )
}

function Member({ member, roles }: { member: Employee; roles: Role[] }) {
    const { branch_id, change, changing } = useAccess()
    const form = useForm({ branch_id, name: member.name, phone: member.phone ?? '' })
    const path = 'team/' + member.id + '/'
    const allowed = (key: string) => member.actions.includes(key)
    const assigned = roles.filter((role) => member.assigned.includes(role.id))
    return (
        <details className="panel">
            <summary>
                {member.name} ·{' '}
                {member.suspended_at
                    ? 'Suspended'
                    : assigned.map((r) => r.name).join(' + ') || 'No local assignment'}
            </summary>
            <div className="stack">
                <p>
                    {member.email} · {member.phone || 'Phone unavailable'}
                </p>
                {allowed('staff.update') && (
                    <form
                        className="grid-fields"
                        onSubmit={(e) => {
                            e.preventDefault()
                            if (form.processing) return
                            form.post('/admin/access/' + path + 'update', { preserveScroll: true })
                        }}
                    >
                        <label>
                            Full name
                            <input
                                name="name"
                                value={form.data.name}
                                required
                                maxLength={100}
                                onChange={(e) => form.setData('name', e.target.value)}
                            />
                        </label>
                        <label>
                            Phone
                            <input
                                name="phone"
                                type="tel"
                                maxLength={32}
                                value={form.data.phone}
                                onChange={(e) => form.setData('phone', e.target.value)}
                            />
                        </label>
                        <FormFeedback busy={form.processing} errors={form.errors} />
                        <div>
                            <button
                                className="btn secondary"
                                disabled={changing || form.processing || !form.isDirty}
                            >
                                Save profile
                            </button>
                        </div>
                    </form>
                )}
                <FormFeedback busy={changing} pending="Updating access…" />
                {(allowed('roles.assign') || allowed('roles.revoke')) && (
                    <fieldset>
                        <legend>Roles at this branch</legend>
                        <div className="actions">
                            {roles.map((role) => {
                                const has = member.assigned.includes(role.id)
                                if (
                                    has
                                        ? !allowed('roles.revoke')
                                        : !allowed('roles.assign') || !role.assignable
                                )
                                    return null
                                const text = (has ? 'Revoke ' : 'Assign ') + role.name
                                return (
                                    <button
                                        key={role.id}
                                        className={'btn ' + (has ? 'danger' : 'secondary')}
                                        disabled={changing}
                                        onClick={() =>
                                            change(
                                                path + 'roles',
                                                { role_id: role.id, assign: !has },
                                                text + ' for ' + member.name + '?',
                                            )
                                        }
                                    >
                                        {text}
                                    </button>
                                )
                            })}
                        </div>
                    </fieldset>
                )}
                <div className="actions">
                    {!member.suspended_at && allowed('staff.revoke_sessions') && (
                        <button
                            className="btn secondary"
                            disabled={changing}
                            onClick={() =>
                                change(
                                    path + 'revoke_sessions',
                                    {},
                                    'End this person’s sessions on all devices?',
                                )
                            }
                        >
                            Revoke sessions
                        </button>
                    )}
                    {!member.suspended_at && allowed('staff.suspend') && (
                        <button
                            className="btn danger"
                            disabled={changing}
                            onClick={() =>
                                change(
                                    path + 'suspend',
                                    {},
                                    'Suspend this account at every branch and end all sessions?',
                                )
                            }
                        >
                            Suspend account
                        </button>
                    )}
                    {member.suspended_at && allowed('staff.reactivate') && (
                        <button
                            className="btn"
                            disabled={changing}
                            onClick={() =>
                                change(
                                    path + 'reactivate',
                                    {},
                                    'Restore this person’s assigned access at all branches?',
                                )
                            }
                        >
                            Reactivate account
                        </button>
                    )}
                </div>
            </div>
        </details>
    )
}

function Team({ team, offers, roles, invites }: AccessProps) {
    const { can, change, changing } = useAccess()
    const [search, setSearch] = useState('')
    const filtered = team.filter((m) => (m.name + ' ' + m.email).toLowerCase().includes(search.toLowerCase()))
    return (
        <>
            {offers.length > 0 && <Invite offers={offers} roles={roles} />}
            {!!invites.length && (
                <section className="panel stack">
                    <h2>Pending invitations</h2>
                    <FormFeedback busy={changing} pending="Updating invitation…" />
                    {invites.map((invite) => (
                        <div key={invite.id} className="actions">
                            <strong>{invite.name}</strong>
                            <span>{invite.email}</span>
                            <small>Valid until {stamp(invite.expires_at)}</small>
                            {invite.canResend && (
                                <button
                                    className="btn secondary"
                                    disabled={changing}
                                    onClick={() =>
                                        change(
                                            'invitations/' + invite.id + '/resend',
                                            {},
                                            'Replace the existing link?',
                                        )
                                    }
                                >
                                    Resend
                                </button>
                            )}
                            {can('staff.cancel') && (
                                <button
                                    className="btn danger"
                                    disabled={changing}
                                    onClick={() =>
                                        change(
                                            'invitations/' + invite.id + '/cancel',
                                            {},
                                            'Cancel this invitation?',
                                        )
                                    }
                                >
                                    Cancel invitation
                                </button>
                            )}
                        </div>
                    ))}
                </section>
            )}
            <label>
                Find staff
                <input
                    type="search"
                    placeholder="Name or email"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </label>
            {filtered.map((member) => (
                <Member member={member} roles={roles} key={member.id} />
            ))}
            {!filtered.length && (
                <p className="panel">{team.length ? 'No matches found.' : 'No staff records yet.'}</p>
            )}
        </>
    )
}

function RoleEditor({ role, duplicate, close }: { role?: Role; duplicate: boolean; close: () => void }) {
    const { branch_id, permissions } = useAccess()
    const { team } = usePage<Shared & AccessProps>().props
    const edit = role && !duplicate
    const form = useForm({
        branch_id,
        name: (duplicate ? 'Copy of ' : '') + (role?.name ?? ''),
        description: role?.description ?? '',
        permissions: role?.permissions ?? ([] as string[]),
    })
    const { data, setData } = form
    const modules = [...new Set(permissions.map((p) => p.split('.')[0]))]
    return (
        <form
            className="panel stack"
            onSubmit={(e) => {
                e.preventDefault()
                if (form.processing) return
                form.post('/admin/access/roles' + (edit ? '/' + role.id : ''), { onSuccess: close })
            }}
        >
            <h2>{edit ? 'Edit role' : 'New role'}</h2>
            <div className="grid-fields">
                <label>
                    Role name
                    <input
                        required
                        name="name"
                        maxLength={80}
                        value={data.name}
                        onChange={(e) => setData('name', e.target.value)}
                    />
                </label>
                <label>
                    Description
                    <input
                        name="description"
                        maxLength={500}
                        value={data.description}
                        onChange={(e) => setData('description', e.target.value)}
                    />
                </label>
            </div>
            <p>
                Role edits apply to every assigned member across branches. Include view access for each
                workspace the role needs.
            </p>
            <div className="grid-fields" style={{ alignItems: 'stretch' }}>
                {modules.map((module) => (
                    <fieldset key={module}>
                        <legend>{module.toUpperCase()}</legend>
                        {permissions
                            .filter((p) => p.startsWith(module + '.'))
                            .map((p) => (
                                <label key={p} style={{ display: 'block', paddingBlock: 6 }}>
                                    <input
                                        type="checkbox"
                                        checked={data.permissions.includes(p)}
                                        onChange={(e) =>
                                            setData(
                                                'permissions',
                                                e.target.checked
                                                    ? [...data.permissions, p]
                                                    : data.permissions.filter((v) => v !== p),
                                            )
                                        }
                                    />
                                    {p.split('.')[1].replaceAll('_', ' ')}
                                </label>
                            ))}
                    </fieldset>
                ))}
            </div>
            {edit && (
                <section aria-live="polite" className="stack">
                    <h3>Impact at this branch</h3>
                    <p>
                        Assigned staff ·{' '}
                        {team
                            .filter((m) => m.assigned.includes(role.id))
                            .map((m) => m.name)
                            .join(', ') || 'No visible members'}
                    </p>
                    <p>
                        Added ·{' '}
                        {data.permissions.filter((k) => !role.permissions.includes(k)).join(', ') || 'None'}
                    </p>
                    <p>
                        Removed ·{' '}
                        {role.permissions.filter((k) => !data.permissions.includes(k)).join(', ') || 'None'}
                    </p>
                    <small>Staff may retain permissions through other roles at the same branch.</small>
                </section>
            )}
            <FormFeedback busy={form.processing} errors={form.errors} pending="Saving permissions…" />
            <div className="actions">
                <button className="btn" disabled={form.processing || !data.permissions.length}>
                    Save role · {data.permissions.length} permissions
                </button>
                <button type="button" className="btn secondary" disabled={form.processing} onClick={close}>
                    Cancel
                </button>
            </div>
        </form>
    )
}

function Roles({ roles, team }: AccessProps) {
    const { can, permissions, change, changing } = useAccess()
    const [editor, setEditor] = useState<{ role?: Role; duplicate: boolean } | null>(null)
    if (editor) return <RoleEditor {...editor} close={() => setEditor(null)} />
    return (
        <>
            {can('roles.create') && (
                <div>
                    <button className="btn" onClick={() => setEditor({ duplicate: false })}>
                        <Plus size={18} />
                        Create role
                    </button>
                </div>
            )}
            <FormFeedback busy={changing} pending="Updating role…" />
            {roles.map((role) => {
                const members = team.filter((m) => m.assigned.includes(role.id))
                return (
                    <section key={role.id} className="panel stack">
                        <div className="actions">
                            <h2>{role.name}</h2>
                            <Badge>{role.permissions.length} permissions</Badge>
                        </div>
                        {role.description && <p>{role.description}</p>}
                        {can('staff.view') && (
                            <p>
                                <strong>Members here</strong> ·{' '}
                                {members.map((m) => m.name).join(', ') || 'None'}
                            </p>
                        )}
                        <details>
                            <summary>Permission list</summary>
                            <PermissionList items={role.permissions} />
                        </details>
                        <div className="actions">
                            {role.editable && (
                                <button
                                    className="btn secondary"
                                    onClick={() => {
                                        setEditor({ role, duplicate: false })
                                        window.scrollTo(0, 0)
                                    }}
                                >
                                    <Pencil size={16} />
                                    Edit
                                </button>
                            )}
                            {can('roles.create') &&
                                role.permissions.every((p) => permissions.includes(p)) && (
                                    <button
                                        className="btn secondary"
                                        onClick={() => {
                                            setEditor({ role, duplicate: true })
                                            window.scrollTo(0, 0)
                                        }}
                                    >
                                        <Copy size={16} />
                                        Duplicate
                                    </button>
                                )}
                            {role.archivable && (
                                <button
                                    className="btn danger"
                                    disabled={changing}
                                    onClick={() =>
                                        change(
                                            'roles/' + role.id,
                                            { archive: true },
                                            'Archive ' + role.name + '?',
                                        )
                                    }
                                >
                                    Archive
                                </button>
                            )}
                        </div>
                    </section>
                )
            })}
            {!roles.length && <p>No active roles.</p>}
        </>
    )
}

function BranchForm({ branch, team }: { branch?: Branch; team: Employee[] }) {
    const { branch_id, can, change, changing } = useAccess()
    const actor = usePage<Shared>().props.auth.user
    const form = useForm({
        branch_id,
        name: branch?.name ?? '',
        code: branch?.code ?? '',
        address: branch?.address ?? '',
        phone: branch?.phone ?? '',
        hours: branch?.hours ?? '',
        manager_id: branch?.manager_id?.toString() ?? '',
        pickup: branch?.pickup ?? true,
    })
    const { data, setData } = form
    return (
        <form
            className="panel stack"
            onSubmit={(e) => {
                e.preventDefault()
                if (form.processing) return
                form.post('/admin/access/branches' + (branch ? '/' + branch.id : ''), {
                    onSuccess: () => {
                        if (!branch) form.reset()
                    },
                })
            }}
        >
            <h2>{branch ? 'Branch details' : 'New branch'}</h2>
            <div className="grid-fields">
                {(['name', 'code', 'address', 'phone', 'hours'] as const).map((field) => (
                    <label key={field}>
                        {field === 'hours' ? 'Opening hours' : field[0].toUpperCase() + field.slice(1)}
                        <input
                            name={field}
                            type={field === 'phone' ? 'tel' : 'text'}
                            value={data[field]}
                            required={field === 'code' || field === 'name'}
                            maxLength={
                                field === 'code' ? 20 : field === 'name' ? 100 : field === 'phone' ? 32 : 255
                            }
                            onChange={(e) => setData(field, e.target.value)}
                        />
                    </label>
                ))}
                {branch && can('staff.view') && (
                    <label>
                        Branch manager
                        <select
                            name="manager_id"
                            value={data.manager_id}
                            onChange={(e) => setData('manager_id', e.target.value)}
                        >
                            <option value="">Unassigned</option>
                            {team
                                .filter(
                                    (m) =>
                                        !m.suspended_at &&
                                        m.assigned.length &&
                                        (m.id !== actor?.id || m.id === branch.manager_id),
                                )
                                .map((m) => (
                                    <option value={m.id} key={m.id}>
                                        {m.name}
                                    </option>
                                ))}
                        </select>
                    </label>
                )}
            </div>
            <label>
                <input
                    type="checkbox"
                    name="pickup"
                    checked={data.pickup}
                    onChange={(e) => setData('pickup', e.target.checked)}
                />
                Available for pickup
            </label>
            <FormFeedback
                busy={changing || form.processing}
                errors={form.errors}
                pending="Updating branch…"
            />
            <div className="actions">
                <button className="btn" disabled={changing || form.processing}>
                    {branch ? 'Save branch' : 'Create branch'}
                </button>
                {branch && can('branches.deactivate') && (
                    <button
                        className="btn danger"
                        type="button"
                        disabled={changing}
                        onClick={() =>
                            change(
                                'branches/' + branch.id,
                                { deactivate: true },
                                'Close this location to new business?',
                            )
                        }
                    >
                        Deactivate
                    </button>
                )}
            </div>
        </form>
    )
}

function Locations({ branches, team }: AccessProps) {
    const { can, change, changing } = useAccess()
    return (
        <>
            <FormFeedback busy={changing} pending="Updating branch…" />
            {branches.map((branch) =>
                branch.active && can('branches.update') ? (
                    <BranchForm branch={branch} team={team} key={branch.id} />
                ) : (
                    <div className="panel stack" key={branch.id}>
                        <h2>
                            {branch.name} · {branch.code}
                        </h2>
                        <p>
                            {[
                                branch.address,
                                branch.phone,
                                branch.hours,
                                branch.active
                                    ? branch.pickup
                                        ? 'Pickup enabled'
                                        : 'Pickup disabled'
                                    : 'Inactive',
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                        {!branch.active && (
                            <div>
                                <button
                                    className="btn secondary"
                                    disabled={changing}
                                    onClick={() =>
                                        change(
                                            'branches/' + branch.id,
                                            { reactivate: true },
                                            'Reactivate this branch and its staff assignments?',
                                        )
                                    }
                                >
                                    Reactivate
                                </button>
                            </div>
                        )}
                    </div>
                ),
            )}
            {can('branches.create') && <BranchForm team={team} />}
        </>
    )
}

function Changes({ history }: AccessProps) {
    return (
        <section className="panel stack">
            <h2>Latest access changes</h2>
            {!history.length && <p>No changes recorded at this location.</p>}
            {history.map((row) => (
                <details key={row.id}>
                    <summary>
                        {row.action} · {row.subject} · {stamp(row.created_at)}
                    </summary>
                    <p>{row.actor_id ? 'Account ' + row.actor_id : 'Account activation'}</p>
                    <p>Before · {row.prior}</p>
                    <p>After · {row.changes}</p>
                </details>
            ))}
        </section>
    )
}

export default function Access(props: AccessProps) {
    const { can, branch_id } = useAccess()
    const tabs = [
        { label: 'Team', icon: UsersRound, body: Team, key: 'staff.view' },
        { label: 'Roles', icon: ShieldCheck, body: Roles, key: 'roles.view' },
        { label: 'Branches', icon: Building2, body: Locations, key: 'branches.view' },
        { label: 'History', icon: History, body: Changes, key: 'audit.view' },
    ].filter((t) => can(t.key))
    const [view, setView] = useState(tabs[0].key)
    const selected = tabs.find((t) => t.key === view) ?? tabs[0]
    const Section = selected.body
    return (
        <div className="desk stack">
            <ShopHead title="Team & access" />
            <h1>Team &amp; access</h1>
            <nav className="actions" aria-label="Access settings">
                {tabs.map(({ key, label, icon: Icon }) => (
                    <button
                        key={key}
                        className="btn secondary"
                        aria-pressed={selected.key === key}
                        onClick={() => setView(key)}
                    >
                        <Icon size={18} />
                        {label}
                    </button>
                ))}
            </nav>
            <Section key={branch_id} {...props} />
        </div>
    )
}
