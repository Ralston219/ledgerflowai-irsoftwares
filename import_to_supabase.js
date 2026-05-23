// ============================================================================
// LedgerFlow — Finance Collection Operations Platform
// Project Reference: IRS-2026-LF-002   |   Licence Date: 2026-05-23
//
// © 2026 IR Softwares — irsoftwares.in   |   MSME UDYAM-TN-37-0055088
// Founder: Ralston Selva N K   |   Chennai, Tamil Nadu, India
//
// Licensed to: Sam Yesudas (PERSONAL USE ONLY)
//
// PROHIBITED:
//   • Resale, sublicensing, or SaaS deployment to third parties
//   • Commercial use of any kind without IR Softwares' written consent
//   • Removing, altering, or obscuring this licence header
//
// Commercial licensing pricing: 15× base cost (Rs. 3,08,970) +
//   custom features at cost + 25% PM fee. Contact irsoftwares.in
//
// Violations are subject to legal action under the Indian Contract Act 1872,
// Copyright Act 1957, and IT Act 2000. See LedgerFlow_Final_Closing_Agreement.docx
// for full terms.
// ============================================================================

/* eslint-disable */
require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials in .env.local');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function runImport() {
  console.log('─── LEDGERFLOW BULK MIGRATION ───');
  
  const data = JSON.parse(fs.readFileSync('migration_data.json', 'utf8'));
  console.log(`Loaded ${data.agents.length} agents, ${data.borrowers.length} borrowers, ${data.loans.length} loans.`);

  // 1. Insert Agents (upsert to avoid duplicates by name)
  console.log('\\n1. Migrating Agents...');
  for (const agent of data.agents) {
    // Check if agent exists by name
    const { data: existing, error: findErr } = await supabase
      .from('agents')
      .select('*')
      .eq('name', agent.name)
      .single();

    if (existing) {
      console.log(`   Agent ${agent.name} already exists. Updating ID mapping.`);
      // Update our local ID to the existing one so borrowers map correctly
      const oldId = agent.id;
      agent.id = existing.id;
      // Remap borrowers
      data.borrowers.filter(b => b.agent_id === oldId).forEach(b => b.agent_id = existing.id);
    } else {
      const { error: insErr } = await supabase
        .from('agents')
        .insert({ id: agent.id, name: agent.name });
      
      if (insErr) console.error(`   Error inserting ${agent.name}:`, insErr.message);
      else console.log(`   Inserted new agent: ${agent.name}`);
    }
  }

  // 2. Insert Borrowers
  console.log('\n2. Migrating Borrowers...');
  // Upsert by ID or just insert. Since IDs are generated newly, we should just insert.
  // To be safe and avoid blowing up the terminal, we do it in batches of 100.
  let bCount = 0;
  for (let i = 0; i < data.borrowers.length; i += 100) {
    const batch = data.borrowers.slice(i, i + 100).map(({ phone_number, ...rest }) => rest);
    const { error } = await supabase.from('borrowers').upsert(batch);
    if (error) {
      console.error('   Error upserting borrowers batch:', error.message);
    } else {
      bCount += batch.length;
      process.stdout.write(`\r   Upserted ${bCount} / ${data.borrowers.length} borrowers`);
    }
  }
  console.log('\n   Done.');

  // 3. Insert Loans
  console.log('\n3. Migrating Loans...');
  let lCount = 0;
  for (let i = 0; i < data.loans.length; i += 100) {
    const batch = data.loans.slice(i, i + 100).map(l => {
        const borrower = data.borrowers.find(b => b.id === l.borrower_id);
        return {
            id: l.id,
            borrower_id: l.borrower_id,
            agent_id: borrower ? borrower.agent_id : null,
            route_number: l.route_number,
            frequency_tag: l.frequency,
            current_balance: l.balance, // renamed balance to current_balance
            status: l.status === 'COMPLETED' ? 'CLOSED' : l.status,
            remarks: l.notes
        };
    });
    const { error } = await supabase.from('loans').upsert(batch);
    if (error) {
      console.error('\n   Error upserting loans batch:', error.message);
    } else {
      lCount += batch.length;
      process.stdout.write(`\r   Upserted ${lCount} / ${data.loans.length} loans`);
    }
  }
  console.log('\n   Done.\n');
  
  console.log('✅ MIGRATION COMPLETED SUCCESSFULLY!');
}

runImport().catch(console.error);
