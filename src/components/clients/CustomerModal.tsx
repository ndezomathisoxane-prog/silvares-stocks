import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Customer } from '../../types';
import { X, Users, Check } from 'lucide-react';

interface CustomerModalProps {
  customer: Customer | null;
  onClose: () => void;
  onCreated?: (customer: Customer) => void;
}

export const CustomerModal: React.FC<CustomerModalProps> = ({
  customer,
  onClose,
  onCreated,
}) => {
  const { addCustomer, updateCustomer, customers, organization } = useApp();

  const [name, setName] = useState(customer?.name || '');
  const [code, setCode] = useState(
    customer?.code || `CLI-${String(customers.length + 1).padStart(3, '0')}`
  );
  const [phone, setPhone] = useState(customer?.phone || '');
  const [email, setEmail] = useState(customer?.email || '');
  const [city, setCity] = useState(customer?.city || organization.city || '');
  const [address, setAddress] = useState(customer?.address || '');
  const [taxId, setTaxId] = useState(customer?.taxId || '');
  const [maxCredit, setMaxCredit] = useState<number>(customer?.maxCredit ?? 200000);
  const [notes, setNotes] = useState(customer?.notes || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const cleanMaxCredit = Math.max(0, Math.round(Number(maxCredit) || 0));

    if (customer) {
      updateCustomer({
        ...customer,
        code: code.trim().toUpperCase() || customer.code,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        city: city.trim() || undefined,
        address: address.trim() || undefined,
        taxId: taxId.trim() || undefined,
        maxCredit: cleanMaxCredit,
        notes: notes.trim() || undefined,
      });
    } else {
      const created = addCustomer({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        city: city.trim() || undefined,
        address: address.trim() || undefined,
        taxId: taxId.trim() || undefined,
        maxCredit: cleanMaxCredit,
        notes: notes.trim() || undefined,
      });
      if (onCreated) onCreated(created);
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full shadow-2xl overflow-hidden my-6">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-400">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                {customer ? 'Modifier la fiche client' : 'Nouveau Client'}
              </h2>
              <p className="text-xs text-slate-400">
                Coordonnées commerciales, suivi d&apos;encours et plafond de crédit
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-slate-300 font-medium mb-1">
                Nom complet / Entreprise *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Société Teranga SARL"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">Code Client</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono uppercase focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-medium mb-1">
                Téléphone / WhatsApp *
              </label>
              <input
                type="text"
                required
                placeholder="+221 77 123 45 67"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">E-mail</label>
              <input
                type="email"
                placeholder="client@entreprise.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-300 font-medium mb-1">Ville</label>
              <input
                type="text"
                placeholder="Ex: Dakar, Douala..."
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">NINEA / NIF</label>
              <input
                type="text"
                placeholder="Optionnel"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">
                Plafond Crédit (FCFA)
              </label>
              <input
                type="number"
                min={0}
                value={maxCredit}
                onChange={(e) => setMaxCredit(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-300 font-medium mb-1">Adresse complète</label>
            <input
              type="text"
              placeholder="Quartier, avenue, repère..."
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-medium mb-1">Notes internes</label>
            <textarea
              rows={2}
              placeholder="Conditions particulières, personne de contact, historique..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-emerald-500 resize-none"
            />
          </div>

          <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg font-medium transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>{customer ? 'Enregistrer' : 'Créer le client'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
