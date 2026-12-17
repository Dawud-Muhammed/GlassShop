import { GlassTabs } from './vendor/glass-tabs'
import './collection-tabs.css'

type Category = 'all' | 'optical' | 'sun'
type Props = {
    value: Category
    options: [Category, string][]
    onChange: (next: Category) => void
}

export function CollectionTabs({ value, options, onChange }: Props) {
    return (
        <GlassTabs
            className="categories"
            aria-label="Frame category"
            size="lg"
            value={value}
            onValueChange={onChange}
            options={options.map(([value, label]) => ({ value, label }))}
            highlightClassName="category-highlight"
        />
    )
}
