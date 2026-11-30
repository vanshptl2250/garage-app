-- ============================================================================
-- Two-Wheeler Garage Pro: 004_seed_defaults.sql
-- Idempotent baseline configuration, spare-part categories, & labour services
-- (No fake sample customers/jobs — strictly operational reference defaults)
-- ============================================================================

-- 1. Singleton garage_settings record
INSERT INTO public.garage_settings (
  singleton_key,
  garage_name,
  invoice_prefix,
  next_invoice_number,
  job_card_prefix,
  next_job_card_number,
  tax_enabled,
  tax_mode,
  default_parts_gst,
  default_labour_gst,
  currency,
  date_format
)
VALUES (
  true,
  'Two-Wheeler Garage Pro',
  'INV',
  1001,
  'JC',
  1001,
  true,
  'exclusive',
  18,
  18,
  'INR',
  'DD/MM/YYYY'
)
ON CONFLICT (singleton_key) DO NOTHING;

-- 2. Standard Two-Wheeler Spare Part Categories
INSERT INTO public.product_categories (name, description, sort_order) VALUES
  ('Engine oil', '4T synthetic, semi-synthetic, mineral engine oils and gear oils', 1),
  ('Brake pads', 'Front and rear disc brake pads for motorcycles and scooters', 2),
  ('Brake shoes', 'Drum brake shoes and springs', 3),
  ('Clutch plates', 'Clutch plate kits, pressure plates, and clutch springs', 4),
  ('Air filters', 'Foam and paper air filter elements', 5),
  ('Oil filters', 'Cartridge and spin-on oil filters', 6),
  ('Spark plugs', 'Standard, platinum, and iridium spark plugs', 7),
  ('Batteries', '12V VRLA / AGM two-wheeler batteries', 8),
  ('Tyres and tubes', 'Tubeless tyres, tube-type tyres, and butyl inner tubes', 9),
  ('Chains and sprockets', 'Drive chains, O-ring chains, and front/rear sprocket kits', 10),
  ('Cables', 'Throttle, clutch, front brake, and speedometer cables', 11),
  ('Indicators', 'LED and bulb turn signal indicators and flasher relays', 12),
  ('Headlights', 'LED/halogen headlight bulbs, reflectors, and assemblies', 13),
  ('Electrical parts', 'CDI, RR units, ignition coils, stators, starters, and switches', 14),
  ('Body parts', 'Fenders, mirrors, visors, panels, levers, and footrests', 15),
  ('Other accessories', 'Helmets, grips, lubricants, consumables, and general accessories', 16)
ON CONFLICT (name) DO NOTHING;

-- 3. Configurable Standard Labour Services
INSERT INTO public.labour_services (name, description, standard_charge, estimated_duration_minutes, gst_percentage) VALUES
  ('General servicing', 'Complete periodic inspection, cleaning, lubrication, and tune-up', 350.00, 90, 18),
  ('Engine oil replacement', 'Drain old oil, clean strainer/replace filter, refill fresh oil', 100.00, 20, 18),
  ('Brake servicing', 'Brake pad/shoe cleaning, adjustment, and fluid check', 150.00, 30, 18),
  ('Clutch repair', 'Clutch cable/plate inspection, replacement, and free-play tuning', 450.00, 90, 18),
  ('Chain adjustment', 'Chain tensioning, cleaning, and lubrication', 80.00, 20, 18),
  ('Chain replacement', 'Complete chain and sprocket kit replacement', 300.00, 60, 18),
  ('Battery replacement', 'Old battery removal, terminal cleaning, new battery fitment & voltage check', 100.00, 20, 18),
  ('Tyre replacement', 'Wheel removal, tyre/tube replacement, and balancing check', 180.00, 35, 18),
  ('Puncture repair', 'Tubeless plug or tube patch puncture repair', 80.00, 20, 18),
  ('Engine repair', 'Top-end/full engine overhaul, valve clearance, and piston/ring work', 1800.00, 360, 18),
  ('Electrical repair', 'Wiring diagnostics, stator/RR/battery charging fault resolution', 250.00, 60, 18),
  ('Washing', 'Foam wash, chain degreasing, and polish', 100.00, 30, 18),
  ('Other custom repairs', 'Custom diagnostic or mechanical repair work', 200.00, 45, 18)
ON CONFLICT (name) DO NOTHING;
