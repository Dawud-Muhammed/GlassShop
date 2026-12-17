import { Form, Link, usePage } from '@inertiajs/react'
import { Pager, type Page } from '../components/DeskNav'
import { ShopHead } from '../components/ShopHead'
import { stamp, type Shared } from '../types'

type Customer = { id: number; name: string; email: string; purchases: number; latest: string }
type Activity = { id: number; actor: string | null; created_at: string; action: string; subject: string }
type Props = { q: string } & (
    { audit: true; records: Page<Activity> } | { audit: false; records: Page<Customer> }
)

export default function Directory(props: Props) {
    const { workspace } = usePage<Shared>().props
    const orders = workspace!.permissions.includes('orders.view')
    const title = props.audit ? 'Activity history' : 'Customers'
    const url = props.audit ? '/admin/activity' : '/admin/customers'
    return (
        <div className="desk stack">
            <ShopHead title={title} />
            <h1>{title}</h1>
            <Form className="actions" action={url} method="get">
                <label>
                    {props.audit ? 'Action or record' : 'Name, phone, email or order number'}
                    <input type="search" name="q" maxLength={100} defaultValue={props.q} />
                </label>
                <button className="btn">Search</button>
                {props.q && (
                    <Link href={url} className="btn secondary">
                        Clear
                    </Link>
                )}
            </Form>
            {props.records.total === 0 && <p className="panel">No matching records at this branch.</p>}
            {props.audit
                ? props.records.data.map((a) => (
                      <article key={a.id} className="panel stack">
                          <strong>
                              {a.action} · {a.subject}
                          </strong>
                          <p className="small muted">
                              {a.actor || 'System'} · {stamp(a.created_at)}
                          </p>
                      </article>
                  ))
                : props.records.data.map((c) => (
                      <article key={c.id} className="panel stack">
                          <h2>{c.name}</h2>
                          <p>
                              {c.email} · {c.purchases} order{c.purchases === 1 ? '' : 's'}
                          </p>
                          <p className="small muted">Last request · {stamp(c.latest)}</p>
                          {orders && (
                              <Link className="under" href={'/admin/orders?customer=' + c.id}>
                                  View orders
                              </Link>
                          )}
                      </article>
                  ))}
            <Pager page={props.records} />
        </div>
    )
}
